// Group 2: settlement (g2_settlement.sql) on PGlite, plus the fee, the QR and the fee sheet.
// Follows docs/group-2-merchant-qr/CONTROLS.md test cases Q1-Q5.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { C, D } from "@/backend/lib/core/ledger-rules";
import { MERCHANT_FEES, merchantFeeSheet, settlementFee, settlementQuote } from "@/backend/lib/merchant/fees";
import { qrPayload, qrSvg } from "@/backend/lib/merchant/qr";
import { entriesFor, type Party } from "@/backend/lib/wallet/postings";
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

async function person(wallet: string, role: string, city = "Dhaka"): Promise<Party> {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, 'Test ' || $1, $2, $3, 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, role, city],
  );
  return { id: rows[0].id, wallet_id: wallet, role, city, name: "Test " + wallet };
}

const balance = async (code: string) =>
  Number((await pg.query<{ balance: string }>("select balance from public.balances where code = $1", [code])).rows[0].balance);

/** A customer paying a shop through wallet_payment(), as the API does. */
async function payShop(c: Party, m: Party, amount: number) {
  const { rows } = await pg.query<{ r: { txn_id: string; status: string; rule: string | null } }>(
    "select public.wallet_payment($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb) as r",
    [
      JSON.stringify({ id: id(), product_line: "merchant", txn_type: "merchant_pay", from_user: c.id, to_user: m.id, amount, fee: 0, channel: "qr", city: c.city, device: "known-phone", merchant_code: `M-${m.wallet_id}` }),
      JSON.stringify(entriesFor("merchant_pay", c, m, amount, 0).filter((e) => e.debit + e.credit > 0)),
      JSON.stringify({ actor: c.wallet_id, action: "merchant_pay_attempt", detail: "test" }),
      JSON.stringify(WALLET_LIMITS),
    ],
  );
  return rows[0].r;
}

type Settle = { status: string; txn_id?: string; amount?: number; fee?: number; net?: number };
async function settle(wallet: string, amount: number | null, extra: object = {}) {
  const { rows } = await pg.query<{ r: Settle }>("select public.settle_merchant($1, $2, $3, $4::jsonb, $5) as r", [
    wallet,
    amount,
    MERCHANT_FEES.settlement.value,
    JSON.stringify({ id: id(), channel: "web", ...extra }),
    wallet,
  ]);
  return rows[0].r;
}

let agent: Party, shop: Party, shop2: Party, cust: Party, cust2: Party;

beforeAll(async () => {
  pg = await freshDb();
  agent = await person("01811000001", "agent");
  shop = await person("01911000001", "merchant");
  shop2 = await person("01911000002", "merchant", "Chattogram");
  cust = await person("01711000001", "customer");
  cust2 = await person("01711000002", "customer");
  await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
    JSON.stringify({ id: id(), product_line: "wallet", txn_type: "float_issue", to_user: agent.id, amount: 100_000, channel: "agent", city: "Dhaka", status: "success" }),
    JSON.stringify([D("SYS-ISSUE", 100_000), C("A-01811000001", 100_000)]),
  ]);
  for (const c of [cust, cust2]) {
    await pg.query("insert into public.devices (user_id, device, first_seen) values ($1, 'known-phone', now() - interval '30 days')", [c.id]);
    await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
      JSON.stringify({ id: id(), product_line: "wallet", txn_type: "cash_in", from_user: agent.id, to_user: c.id, amount: 20_000, channel: "agent", city: "Dhaka", status: "success" }),
      JSON.stringify([D("A-01811000001", 20_000), C(`W-${c.wallet_id}`, 20_000)]),
    ]);
  }
});

describe("pay a shop (Q1)", () => {
  it("Tk 120: free for the customer, the shop's unsettled takings go up by 120", async () => {
    const r = await payShop(cust, shop, 120);
    expect(r).toMatchObject({ status: "success", rule: null });
    expect(await balance("MU-01911000001")).toBe(120);
    expect(await balance("W-01711000001")).toBe(20_000 - 120);
  });
});

describe("settle (Q2)", () => {
  it("Tk 3,460: MU -3,460, MS +3,425, SYS-FEE +35, debits = credits", async () => {
    await payShop(cust, shop, 3_340); // 120 + 3,340 = 3,460 unsettled
    const fee0 = await balance("SYS-FEE");
    const r = await settle("01911000001", 3_460);
    expect(r).toMatchObject({ status: "success", amount: 3_460, fee: 35, net: 3_425 });
    expect(await balance("MU-01911000001")).toBe(0);
    expect(await balance("MS-01911000001")).toBe(3_425);
    expect((await balance("SYS-FEE")) - fee0).toBe(35);
    const lines = await pg.query<{ account: string; debit: number; credit: number }>(
      "select account, debit, credit from public.ledger_entries where txn_id = $1 order by debit desc, account",
      [r.txn_id],
    );
    expect(lines.rows).toEqual([
      { account: "MU-01911000001", debit: 3_460, credit: 0 },
      { account: "MS-01911000001", debit: 0, credit: 3_425 },
      { account: "SYS-FEE", debit: 0, credit: 35 },
    ]);
    const t = await pg.query("select product_line, txn_type, fee, status, merchant_code, city from public.transactions where id = $1", [r.txn_id]);
    expect(t.rows[0]).toEqual({ product_line: "merchant", txn_type: "settlement", fee: 35, status: "success", merchant_code: "M-01911000001", city: "Dhaka" });
    const a = await pg.query<{ action: string; detail: string }>("select action, detail from public.audit_log where txn_id = $1", [r.txn_id]);
    expect(a.rows).toEqual([{ action: "settlement_posted", detail: "M-01911000001: Tk 3460 takings, fee Tk 35 (1%), Tk 3425 to the settled balance" }]);
  });

  it("settles only the amount the merchant saw, and leaves the rest unsettled", async () => {
    await payShop(cust, shop, 500);
    const r = await settle("01911000001", 200);
    expect(r).toMatchObject({ status: "success", amount: 200, fee: 2, net: 198 });
    expect(await balance("MU-01911000001")).toBe(300);
    const a = await pg.query<{ detail: string }>("select detail from public.audit_log where txn_id = $1", [r.txn_id]);
    expect(a.rows[0].detail).toContain("(Tk 300 still unsettled)");
  });

  it("refuses an amount above what is unsettled now (settled in the meantime)", async () => {
    await expect(settle("01911000001", 5_000)).rejects.toThrow(/settle_changed:300/);
    expect(await balance("MU-01911000001")).toBe(300);
  });

  it("a fee that rounds to Tk 0 posts two lines, no SYS-FEE line", async () => {
    await payShop(cust2, shop2, 40);
    const r = await settle("01911000002", null);
    expect(r).toMatchObject({ status: "success", amount: 40, fee: 0, net: 40 });
    const lines = await pg.query("select 1 from public.ledger_entries where txn_id = $1", [r.txn_id]);
    expect(lines.rows).toHaveLength(2);
  });
});

describe("nothing to settle (Q3)", () => {
  it("is refused: no transaction, no ledger line, a settlement_refused audit line", async () => {
    const before = (await pg.query<{ n: number }>("select count(*)::int as n from public.transactions")).rows[0].n;
    const r = await settle("01911000002", null);
    expect(r).toEqual({ status: "nothing" });
    expect((await pg.query<{ n: number }>("select count(*)::int as n from public.transactions")).rows[0].n).toBe(before);
    const a = await pg.query<{ actor: string; detail: string }>(
      "select actor, detail from public.audit_log where action = 'settlement_refused' order by id desc limit 1",
    );
    expect(a.rows[0]).toEqual({ actor: "01911000002", detail: "M-01911000002: no unsettled takings" });
  });
});

describe("a held payment (Q4)", () => {
  it("is not in the takings and not settled until the ops desk releases it", async () => {
    // a customer who has not paid anyone yet, so velocity holds exactly the 6th payment
    const c = await person("01711000003", "customer");
    await pg.query("insert into public.devices (user_id, device, first_seen) values ($1, 'known-phone', now() - interval '30 days')", [c.id]);
    await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
      JSON.stringify({ id: id(), product_line: "wallet", txn_type: "cash_in", from_user: agent.id, to_user: c.id, amount: 1_000, channel: "agent", city: "Dhaka", status: "success" }),
      JSON.stringify([D("A-01811000001", 1_000), C("W-01711000003", 1_000)]),
    ]);
    for (let i = 0; i < 5; i++) expect((await payShop(c, shop2, 50)).status).toBe("success"); // 250 posted
    const held = await payShop(c, shop2, 50); // 6th in 10 minutes → velocity
    expect(held.status).toBe("held");
    expect(await balance("MU-01911000002")).toBe(250);
    expect(await settle("01911000002", null)).toMatchObject({ amount: 250 });
    expect(await balance("MU-01911000002")).toBe(0);
    await pg.query("select public.release_hold($1, '01511000001')", [held.txn_id]);
    expect(await balance("MU-01911000002")).toBe(50);
  });
});

describe("only a shop can be settled", () => {
  it("refuses a customer's wallet", async () => {
    await expect(settle("01711000001", null)).rejects.toThrow(/not_merchant:01711000001/);
  });

  it("is not callable by anon or authenticated", async () => {
    const g = await pg.query(
      "select grantee from information_schema.routine_privileges where routine_name = 'settle_merchant' and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(g.rows).toEqual([]);
  });
});

describe("seed-only created_at", () => {
  it("dates the settlement row and its audit line", async () => {
    await payShop(cust, shop2, 1_000);
    const when = "2026-11-20T15:30:00.000Z";
    const r = await settle("01911000002", null, { created_at: when });
    const t = await pg.query<{ created_at: Date }>("select created_at from public.transactions where id = $1", [r.txn_id]);
    const a = await pg.query<{ at: Date }>("select at from public.audit_log where txn_id = $1", [r.txn_id]);
    expect(t.rows[0].created_at.toISOString()).toBe(when);
    expect(a.rows[0].at.toISOString()).toBe(when);
  });
});

describe("fees, QR, fee sheet", () => {
  it("settlement fee is 1% rounded to the taka, the same as the database", () => {
    expect(settlementFee(3_460)).toBe(35);
    expect(settlementFee(49)).toBe(0);
    expect(settlementFee(50)).toBe(1);
    expect(settlementFee(150)).toBe(2);
    expect(settlementQuote(3_460)).toEqual({ amount: 3_460, fee: 35, net: 3_425 });
  });

  it("the QR holds only a pay link with the shop code (and an optional amount)", async () => {
    expect(qrPayload("https://hatbazar.example", "01911000001")).toBe("https://hatbazar.example/pay?to=M-01911000001");
    expect(qrPayload("http://localhost:3000", "01911000001", 120)).toBe("http://localhost:3000/pay?to=M-01911000001&amount=120");
    const svg = await qrSvg(qrPayload("http://localhost:3000", "01911000001"));
    expect(svg).toMatch(/^<svg/);
  });

  it("the fee sheet shows the settlement fee from the same number", () => {
    const sheet = merchantFeeSheet();
    expect(sheet.group).toBe(2);
    expect(sheet.fees.find((f) => f.type === "settlement")).toMatchObject({ value: MERCHANT_FEES.settlement.value, paid_by: "shop" });
  });
});
