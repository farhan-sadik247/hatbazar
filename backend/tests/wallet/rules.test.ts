// The three wallet fraud rules and the ops desk's hold review (g1_wallet_rules.sql), on PGlite.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { C, D } from "@/backend/lib/core/ledger-rules";
import { entriesFor, type Party } from "@/backend/lib/wallet/postings";
import { feeFor, type PaymentType } from "@/backend/lib/wallet/fees";
import { WALLET_LIMITS } from "@/backend/lib/wallet/rules";
import { freshDb } from "../helpers/pg";

let pg: PGlite;
const people: Record<string, Party> = {};
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
// Unique, valid transaction ids (A-Z 2-9, no 0/O/1/I) for the test.
const ids = (() => {
  let i = 0;
  return () => {
    let x = i++;
    let s = "";
    for (let k = 0; k < 8; k++) {
      s = ALPHA[x % ALPHA.length] + s;
      x = Math.floor(x / ALPHA.length);
    }
    return s;
  };
})();

async function person(wallet: string, role: string, tier = "full", city = "Dhaka"): Promise<Party> {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, 'Test ' || $1, $2, $3, $4, null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, role, city, tier],
  );
  const p = { id: rows[0].id, wallet_id: wallet, role, city, name: "Test " + wallet };
  people[wallet] = p;
  return p;
}

const balance = async (code: string) =>
  Number((await pg.query<{ balance: string }>("select balance from public.balances where code = $1", [code])).rows[0].balance);

/** Agent cash-in straight through record_transaction (no rules apply to cash-in). */
async function cashIn(agent: Party, to: Party, amount: number) {
  await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
    JSON.stringify({
      id: ids(), product_line: "wallet", txn_type: "cash_in", from_user: agent.id, to_user: to.id,
      amount, channel: "agent", city: to.city, status: "success",
    }),
    JSON.stringify([D(`A-${agent.wallet_id}`, amount), C(`W-${to.wallet_id}`, amount)]),
  ]);
}

/** A customer payment through wallet_payment(), exactly as the API calls it. */
async function pay(
  type: PaymentType,
  from: Party,
  to: Party,
  amount: number,
  device = "known-phone",
  limits: object = WALLET_LIMITS,
  createdAt?: string, // seed-only past time
) {
  const fee = feeFor(type, amount);
  const { rows } = await pg.query<{ r: { txn_id: string; status: string; rule: string | null; reason: string | null } }>(
    "select public.wallet_payment($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb) as r",
    [
      JSON.stringify({
        id: ids(), product_line: type === "merchant_pay" ? "merchant" : "wallet", txn_type: type,
        from_user: from.id, to_user: to.id, amount, fee, channel: type === "merchant_pay" ? "qr" : type === "send" ? "web" : "agent",
        city: from.city, device, provider_ref: "HPTEST", created_at: createdAt,
      }),
      JSON.stringify(entriesFor(type, from, to, amount, fee)),
      JSON.stringify({ actor: from.wallet_id, action: `${type}_attempt`, detail: "test" }),
      JSON.stringify(limits),
    ],
  );
  return rows[0].r;
}

const auditFor = async (txnId: string) =>
  (await pg.query<{ action: string; rule: string | null }>("select action, rule from public.audit_log where txn_id = $1 order by id", [txnId])).rows;
const linesFor = async (txnId: string) =>
  (await pg.query("select 1 from public.ledger_entries where txn_id = $1", [txnId])).rows.length;

beforeAll(async () => {
  pg = await freshDb();
  const agent = await person("01811000001", "agent");
  await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
    JSON.stringify({ id: ids(), product_line: "wallet", txn_type: "float_issue", to_user: agent.id, amount: 5_000_000, channel: "agent", city: "Dhaka", status: "success" }),
    JSON.stringify([D("SYS-ISSUE", 5_000_000), C("A-01811000001", 5_000_000)]),
  ]);
  await person("01911000001", "merchant");
  for (const w of ["01711000001", "01711000002", "01711000003", "01711000005", "01711000006", "01711000007"]) {
    await person(w, "customer");
    // every customer has used "known-phone" for a while
    await pg.query("insert into public.devices (user_id, device, first_seen) values ($1, 'known-phone', now() - interval '30 days')", [people[w].id]);
  }
  await person("01711000004", "customer", "basic");
  await pg.query("insert into public.devices (user_id, device, first_seen) values ($1, 'known-phone', now() - interval '30 days')", [people["01711000004"].id]);
  for (const w of ["01711000001", "01711000003", "01711000004", "01711000005", "01711000006"]) await cashIn(agent, people[w], 40_000);
});

describe("a payment with no rule fired", () => {
  it("posts and writes attempt + posted", async () => {
    const r = await pay("send", people["01711000001"], people["01711000002"], 500);
    expect(r).toMatchObject({ status: "success", rule: null });
    expect(await linesFor(r.txn_id)).toBe(3);
    expect((await auditFor(r.txn_id)).map((a) => a.action)).toEqual(["send_attempt", "send_posted"]);
  });

  it("records a refusal (no rule) when the balance is too low", async () => {
    const r = await pay("send", people["01711000002"], people["01711000001"], 10_000); // 01711000002 has Tk 500
    expect(r).toMatchObject({ status: "failed", rule: null });
    expect(r.reason).toMatch(/Not enough balance/);
    expect(await linesFor(r.txn_id)).toBe(0);
    expect((await auditFor(r.txn_id)).map((a) => a.action)).toEqual(["send_attempt", "send_refused"]);
  });
});

describe("daily_send_limit (refuse)", () => {
  it("refuses a send that takes the day over Tk 25,000 and moves nothing", async () => {
    const before = await balance("W-01711000001");
    expect((await pay("send", people["01711000001"], people["01711000002"], 15_000)).status).toBe("success");
    const r = await pay("send", people["01711000001"], people["01711000002"], 12_000);
    expect(r).toMatchObject({ status: "failed", rule: "daily_send_limit" });
    expect(await linesFor(r.txn_id)).toBe(0);
    expect(await auditFor(r.txn_id)).toEqual([
      { action: "send_attempt", rule: null },
      { action: "send_refused", rule: "daily_send_limit" },
    ]);
    expect(await balance("W-01711000001")).toBe(before - 15_005);
  });

  it("uses Tk 5,000 for a basic-tier wallet", async () => {
    expect((await pay("send", people["01711000004"], people["01711000002"], 3_000)).status).toBe("success");
    expect(await pay("send", people["01711000004"], people["01711000002"], 2_500)).toMatchObject({
      status: "failed",
      rule: "daily_send_limit",
    });
  });
});

describe("monthly_send_limit (refuse)", () => {
  it("is Tk 3,00,000 a month (with the daily Tk 25,000)", () => {
    expect(WALLET_LIMITS.monthly_send.all).toBe(300_000);
    expect(WALLET_LIMITS.daily_send.full).toBe(25_000);
  });

  it("refuses a send that takes the month over the limit, even when today is under the daily limit", async () => {
    // A small monthly limit and a huge daily one isolate the monthly rule without moving dates.
    const limits = { ...WALLET_LIMITS, daily_send: { full: 1_000_000, basic: 1_000_000 }, monthly_send: { all: 3_000 } };
    const c = people["01711000006"];
    expect((await pay("send", c, people["01711000002"], 2_000, "known-phone", limits)).status).toBe("success");
    const r = await pay("send", c, people["01711000002"], 1_500, "known-phone", limits);
    expect(r).toMatchObject({ status: "failed", rule: "monthly_send_limit" });
    expect(await linesFor(r.txn_id)).toBe(0);
    expect((await auditFor(r.txn_id)).at(-1)).toEqual({ action: "send_refused", rule: "monthly_send_limit" });
  });
});

describe("velocity (hold)", () => {
  it("holds the 6th payment attempt in 10 minutes, with the entries stored and the balance unchanged", async () => {
    const c = people["01711000003"];
    for (let i = 0; i < 5; i++) expect((await pay("merchant_pay", c, people["01911000001"], 40)).status).toBe("success");
    const before = await balance("W-01711000003");
    const r = await pay("merchant_pay", c, people["01911000001"], 40);
    expect(r).toMatchObject({ status: "held", rule: "velocity" });
    expect(await linesFor(r.txn_id)).toBe(0);
    expect(await balance("W-01711000003")).toBe(before);
    const { rows } = await pg.query<{ pending: unknown[] }>("select pending from public.transactions where id = $1", [r.txn_id]);
    expect(rows[0].pending).toHaveLength(2);
    expect((await auditFor(r.txn_id)).at(-1)).toEqual({ action: "hold_placed", rule: "velocity" });
  });
});

describe("cashout_after_cashin (hold)", () => {
  it("holds a big cash-out after a big cash-in today from a new device", async () => {
    const c = people["01711000005"]; // cashed in Tk 40,000 today in beforeAll
    await pg.query("insert into public.devices (user_id, device) values ($1, 'new-phone')", [c.id]);
    const r = await pay("cash_out", c, people["01811000001"], 9_000, "new-phone");
    expect(r).toMatchObject({ status: "held", rule: "cashout_after_cashin" });
  });

  it("lets the same cash-out through from the owner's usual device", async () => {
    const r = await pay("cash_out", people["01711000006"], people["01811000001"], 9_000, "known-phone");
    expect(r).toMatchObject({ status: "success", rule: null });
  });

  it("does not apply to cash-outs of Tk 5,000 or less", async () => {
    const r = await pay("cash_out", people["01711000005"], people["01811000001"], 5_000, "new-phone");
    expect(r.rule).not.toBe("cashout_after_cashin");
  });
});

describe("amount_spike (hold)", () => {
  /** A fresh customer with Tk 40,000, a known phone, and these earlier shop payments. */
  async function walletWith(wallet: string, earlier: number[], at?: string) {
    const c = await person(wallet, "customer");
    await pg.query("insert into public.devices (user_id, device, first_seen) values ($1, 'known-phone', now() - interval '30 days')", [c.id]);
    await cashIn(people["01811000001"], c, 40_000);
    for (const a of earlier) expect((await pay("merchant_pay", c, people["01911000001"], a, "known-phone", WALLET_LIMITS, at)).status).toBe("success");
    return c;
  }

  it("holds Tk 6,000 from a wallet whose payments average Tk 500, and moves nothing", async () => {
    const c = await walletWith("01711000008", [500, 500, 500]);
    const before = await balance("W-01711000008");
    const r = await pay("send", c, people["01711000002"], 6_000);
    expect(r).toMatchObject({ status: "held", rule: "amount_spike" });
    expect(await linesFor(r.txn_id)).toBe(0);
    expect(await balance("W-01711000008")).toBe(before);
    const { rows } = await pg.query<{ detail: string }>(
      "select detail from public.audit_log where txn_id = $1 and action = 'hold_placed'",
      [r.txn_id],
    );
    expect(rows[0].detail).toBe("Tk 6000 is 12.0x this wallet's 7-day average of Tk 500 (3 payments)");
  });

  it("leaves payments under Tk 5,000 alone, however far above the average", async () => {
    const r = await pay("send", people["01711000008"], people["01711000002"], 4_900);
    expect(r).toMatchObject({ status: "success", rule: null });
  });

  it("needs at least 3 payments in the 7 days (a new wallet has no normal yet)", async () => {
    const c = await walletWith("01711000009", [500, 500]);
    expect(await pay("cash_out", c, people["01811000001"], 6_000)).toMatchObject({ status: "success", rule: null });
  });

  it("holds only when the amount is OVER 3x the average (exactly 3x posts)", async () => {
    const c = await walletWith("01711000010", [2_000, 2_000, 2_000]);
    expect(await pay("send", c, people["01711000002"], 6_000)).toMatchObject({ status: "success", rule: null });
  });

  it("counts only the last 7 days", async () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000).toISOString();
    const c = await walletWith("01711000011", [300, 300, 300], eightDaysAgo);
    expect(await pay("merchant_pay", c, people["01911000001"], 6_000)).toMatchObject({ status: "success", rule: null });
  });

  it("a refusal rule still decides first", async () => {
    // basic tier: Tk 5,000 a day, so Tk 6,000 is refused by daily_send_limit, not held by amount_spike
    const c = await person("01711000012", "customer", "basic");
    await pg.query("insert into public.devices (user_id, device, first_seen) values ($1, 'known-phone', now() - interval '30 days')", [c.id]);
    await cashIn(people["01811000001"], c, 20_000);
    for (let i = 0; i < 3; i++) await pay("merchant_pay", c, people["01911000001"], 100);
    expect(await pay("send", c, people["01711000002"], 6_000)).toMatchObject({ status: "failed", rule: "daily_send_limit" });
  });
});

describe("ops desk: release and reject", () => {
  async function newHold() {
    const c = people["01711000007"];
    await cashIn(people["01811000001"], c, 1_000);
    // 5 quick payments, then the 6th is held by velocity
    let r = { txn_id: "", status: "" };
    for (let i = 0; i < 6; i++) r = await pay("merchant_pay", c, people["01911000001"], 10);
    expect(r.status).toBe("held");
    return r.txn_id;
  }

  it("release posts the stored entries, marks success and writes hold_released", async () => {
    const id = await newHold();
    await pg.query("select public.release_hold($1, '01511000001')", [id]);
    const { rows } = await pg.query<{ status: string }>("select status from public.transactions where id = $1", [id]);
    expect(rows[0].status).toBe("success");
    expect(await linesFor(id)).toBe(2);
    expect((await auditFor(id)).at(-1)).toEqual({ action: "hold_released", rule: "velocity" });
  });

  it("a second release is refused (posted once only)", async () => {
    const { rows } = await pg.query<{ id: string }>(
      "select t.id from public.transactions t join public.audit_log a on a.txn_id = t.id where a.action = 'hold_released' limit 1",
    );
    await expect(pg.query("select public.release_hold($1, '01511000001')", [rows[0].id])).rejects.toThrow(/not_held/);
  });

  it("reject marks failed, posts nothing and writes hold_rejected", async () => {
    const c = people["01711000007"];
    // wait out velocity by back-dating this wallet's recent attempts
    await pg.query("update public.transactions set created_at = now() - interval '1 hour' where from_user = $1", [c.id]);
    const id = await newHold();
    await pg.query("select public.reject_hold($1, '01511000001', 'looks like a stolen phone')", [id]);
    const { rows } = await pg.query<{ status: string }>("select status from public.transactions where id = $1", [id]);
    expect(rows[0].status).toBe("failed");
    expect(await linesFor(id)).toBe(0);
    expect((await auditFor(id)).at(-1)).toEqual({ action: "hold_rejected", rule: "velocity" });
  });
});

describe("dhaka_month_start", () => {
  it("is the 1st of the month at midnight in Bangladesh", async () => {
    const { rows } = await pg.query<{ d: Date }>("select public.dhaka_month_start('2026-11-30T19:00:00Z') as d");
    expect(new Date(rows[0].d).toISOString()).toBe("2026-11-30T18:00:00.000Z"); // 01:00 on 1 December in Dhaka
    const { rows: r2 } = await pg.query<{ d: Date }>("select public.dhaka_month_start('2026-11-15T10:00:00Z') as d");
    expect(new Date(r2[0].d).toISOString()).toBe("2026-10-31T18:00:00.000Z"); // 1 November 00:00 in Dhaka
  });
});

describe("dhaka_day_start", () => {
  it("is midnight in Bangladesh (UTC+6)", async () => {
    const { rows } = await pg.query<{ d: Date }>("select public.dhaka_day_start('2026-11-29T19:00:00Z') as d");
    expect(new Date(rows[0].d).toISOString()).toBe("2026-11-29T18:00:00.000Z"); // 01:00 on the 30th in Dhaka
    const { rows: r2 } = await pg.query<{ d: Date }>("select public.dhaka_day_start('2026-11-29T17:59:00Z') as d");
    expect(new Date(r2[0].d).toISOString()).toBe("2026-11-28T18:00:00.000Z"); // 23:59 on the 29th in Dhaka
  });
});
