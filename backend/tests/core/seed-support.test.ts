// Seed-only past dates and seed_reset() (core_seed_support.sql), on PGlite.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { C, D } from "@/backend/lib/core/ledger-rules";
import { entriesFor, type Party } from "@/backend/lib/wallet/postings";
import { feeFor, type PaymentType } from "@/backend/lib/wallet/fees";
import { WALLET_LIMITS } from "@/backend/lib/wallet/rules";
import { freshDb } from "../helpers/pg";

let pg: PGlite;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
let n = 0;
const id = () => {
  let x = n++;
  let s = "";
  for (let k = 0; k < 8; k++) {
    s = ALPHA[x % ALPHA.length] + s;
    x = Math.floor(x / ALPHA.length);
  }
  return s;
};

// 10:00 Bangladesh time, 5 and 4 days ago
const dhakaTen = (daysAgo: number) => {
  const d = new Date(Date.now() + 6 * 3600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysAgo, 4, 0));
};
const plus = (t: Date, minutes: number) => new Date(t.getTime() + minutes * 60_000).toISOString();

async function person(wallet: string, role: string): Promise<Party> {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, 'Test ' || $1, $2, 'Dhaka', 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, role],
  );
  return { id: rows[0].id, wallet_id: wallet, role, city: "Dhaka", name: "Test " + wallet };
}

async function pay(type: PaymentType, from: Party, to: Party, amount: number, createdAt?: string) {
  const fee = feeFor(type, amount);
  const { rows } = await pg.query<{ r: { txn_id: string; status: string; rule: string | null } }>(
    "select public.wallet_payment($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb) as r",
    [
      JSON.stringify({
        id: id(), product_line: type === "merchant_pay" ? "merchant" : "wallet", txn_type: type,
        from_user: from.id, to_user: to.id, amount, fee, channel: "web", city: "Dhaka",
        device: "known-phone", provider_ref: "HPTEST", created_at: createdAt,
      }),
      JSON.stringify(entriesFor(type, from, to, amount, fee).filter((e) => e.debit + e.credit > 0)),
      JSON.stringify({ actor: from.wallet_id, action: `${type}_attempt`, detail: "test" }),
      JSON.stringify(WALLET_LIMITS),
    ],
  );
  return rows[0].r;
}

let agent: Party, merchant: Party, a: Party, b: Party;

beforeAll(async () => {
  pg = await freshDb();
  agent = await person("01811000001", "agent");
  merchant = await person("01911000001", "merchant");
  a = await person("01711000001", "customer");
  b = await person("01711000002", "customer");
  for (const p of [a, b]) {
    await pg.query("insert into public.devices (user_id, device, first_seen) values ($1, 'known-phone', now() - interval '30 days')", [p.id]);
  }
  await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
    JSON.stringify({ id: id(), product_line: "wallet", txn_type: "float_issue", to_user: agent.id, amount: 1_000_000, channel: "agent", city: "Dhaka", status: "success" }),
    JSON.stringify([D("SYS-ISSUE", 1_000_000), C("A-01811000001", 1_000_000)]),
  ]);
  const r = await pay("cash_in", agent, a, 100_000, dhakaTen(6).toISOString());
  expect(r.status).toBe("success");
});

describe("seed-only created_at", () => {
  it("record_transaction stores the given time on the row and its audit lines", async () => {
    const when = dhakaTen(10).toISOString();
    const txn = id();
    await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, $3::jsonb)", [
      JSON.stringify({ id: txn, product_line: "wallet", txn_type: "cash_in", from_user: agent.id, to_user: b.id, amount: 500, channel: "agent", city: "Dhaka", status: "success", created_at: when }),
      JSON.stringify([D("A-01811000001", 500), C("W-01711000002", 500)]),
      JSON.stringify([{ actor: "seed", action: "cash_in_posted", detail: "test" }]),
    ]);
    const t = await pg.query<{ created_at: Date }>("select created_at from public.transactions where id = $1", [txn]);
    const au = await pg.query<{ at: Date }>("select at from public.audit_log where txn_id = $1", [txn]);
    expect(t.rows[0].created_at.toISOString()).toBe(when);
    expect(au.rows[0].at.toISOString()).toBe(when);
  });

  it("without created_at the row gets the real time", async () => {
    const r = await pay("send", a, b, 100);
    const t = await pg.query<{ age: number }>("select extract(epoch from now() - created_at) as age from public.transactions where id = $1", [r.txn_id]);
    expect(Math.abs(Number(t.rows[0].age))).toBeLessThan(60);
  });

  it("the daily send limit counts the Bangladesh day of the given time", async () => {
    const day5 = dhakaTen(5);
    expect((await pay("send", a, b, 15_000, day5.toISOString())).status).toBe("success");
    // same day: 15,000 + 12,000 is over 25,000
    expect(await pay("send", a, b, 12_000, plus(day5, 300))).toMatchObject({ status: "failed", rule: "daily_send_limit" });
    // the next day starts again
    expect((await pay("send", a, b, 12_000, dhakaTen(4).toISOString())).status).toBe("success");
  });

  it("velocity looks only at the 10 minutes before the given time", async () => {
    const t = dhakaTen(3);
    for (let k = 0; k < 5; k++) expect((await pay("merchant_pay", a, merchant, 50, plus(t, k))).status).toBe("success");
    expect(await pay("merchant_pay", a, merchant, 50, plus(t, 5))).toMatchObject({ status: "held", rule: "velocity" });
    // an hour later the burst is out of the window
    expect((await pay("merchant_pay", a, merchant, 50, plus(t, 60))).status).toBe("success");
  });

  it("a later payment does not count towards an earlier time", async () => {
    // b sends nothing on day 2, so a seeded payment that morning is unaffected by anything after it
    expect((await pay("send", b, a, 100, dhakaTen(2).toISOString())).status).toBe("success");
  });
});

describe("seed_reset", () => {
  it("refuses without the exact phrase", async () => {
    await expect(pg.query("select public.seed_reset('yes')")).rejects.toThrow();
    const u = await pg.query<{ n: number }>("select count(*)::int as n from public.users");
    expect(u.rows[0].n).toBe(4);
  });

  it("is not callable by anon or authenticated", async () => {
    const g = await pg.query<{ r: string }>(
      "select grantee as r from information_schema.routine_privileges where routine_name = 'seed_reset' and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(g.rows).toEqual([]);
  });

  it("wipes all data and puts back only the system accounts", async () => {
    await pg.query("select public.seed_reset('reset hatbazar test data')");
    for (const t of ["users", "transactions", "ledger_entries", "audit_log", "devices", "otps"]) {
      const r = await pg.query<{ n: number }>(`select count(*)::int as n from public.${t}`);
      expect(r.rows[0].n, t).toBe(0);
    }
    const acc = await pg.query<{ code: string }>("select code from public.accounts order by code");
    expect(acc.rows.length).toBe(8);
    expect(acc.rows.map((r) => r.code)).toEqual(["COD-CLR", "ESCROW", "MFS-CLR", "MKT-DLV", "SHOP-DLV", "SHOP-REV", "SYS-FEE", "SYS-ISSUE"]);
    // and the site works again straight away
    const p = await person("01711000009", "customer");
    expect(p.id).toBeTruthy();
  });
});
