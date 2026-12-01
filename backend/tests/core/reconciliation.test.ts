// reconciliation() (core_reconciliation.sql) on PGlite: every check passes on a realistic mix of
// payments, settlements and orders, and a broken link is caught and named.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { C, D } from "@/backend/lib/core/ledger-rules";
import { SHOP_FEES } from "@/backend/lib/shop/fees";
import { SHOP_RULES_DB } from "@/backend/lib/shop/rules";
import { entriesFor, type Party } from "@/backend/lib/wallet/postings";
import { WALLET_LIMITS } from "@/backend/lib/wallet/rules";
import { freshDb } from "../helpers/pg";

let pg: PGlite;
const people: Record<string, Party> = {};
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
let n = 0;
const nextId = () => {
  let x = n++;
  let s = "";
  for (let k = 0; k < 8; k++) {
    s = ALPHA[x % ALPHA.length] + s;
    x = Math.floor(x / ALPHA.length);
  }
  return s;
};
let payN = 0;
const payId = () => "PAYCC" + ALPHA[Math.floor(payN / 1024) % 32] + ALPHA[Math.floor(payN / 32) % 32] + ALPHA[payN++ % 32];

async function person(wallet: string, role: string): Promise<Party> {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, 'Test ' || $1, $2, 'Dhaka', 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, role],
  );
  return (people[wallet] = { id: rows[0].id, wallet_id: wallet, role, city: "Dhaka", name: "Test " + wallet });
}
const q = (sql: string, params: unknown[] = []) => pg.query(sql, params);

async function walletPay(type: "send" | "cash_out" | "merchant_pay" | "cash_in", from: Party, to: Party, amount: number, fee: number) {
  await q("select public.wallet_payment($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)", [
    JSON.stringify({ id: nextId(), product_line: type === "merchant_pay" ? "merchant" : "wallet", txn_type: type, from_user: from.id, to_user: to.id, amount, fee, channel: "web", city: "Dhaka", device: "known" }),
    JSON.stringify(entriesFor(type, from, to, amount, fee).filter((e) => e.debit + e.credit > 0)),
    JSON.stringify({ actor: from.wallet_id, action: `${type}_attempt` }),
    JSON.stringify(WALLET_LIMITS),
  ]);
}

async function order(buyer: string, product: number, store: "shop" | "market", method: "mfs" | "cod", pay = true) {
  await q("select public.bag_set($1, $2, 1, 'add')", [people[buyer].id, product]);
  const o = (await q("select public.place_order($1, $2, $3, 'Dhaka', 'House 1, Road 2, Mirpur', 'web', $4::jsonb, null, $5::jsonb, $6) as o", [people[buyer].id, store, method, JSON.stringify(SHOP_FEES), JSON.stringify(SHOP_RULES_DB), nextId()])).rows[0] as { o: { id: number; total: number } };
  if (method === "mfs" && pay) {
    const p = payId();
    await q("insert into public.payments (id, order_id, payer_id, amount, merchant, status, approved_amount) values ($1, $2, $3, $4, 'SHOP', 'authorized', $4)", [p, o.o.id, people[buyer].id, o.o.total]);
    await q("select public.capture_payment($1, $2, $3, $4::jsonb, $5::jsonb)", [o.o.id, people[buyer].id, p, JSON.stringify({ id: nextId() }), JSON.stringify(SHOP_RULES_DB)]);
  }
  return o.o.id;
}
const move = (id: number, to: string, who: string, role: string) =>
  q("select public.advance_order($1, $2, $3, $4, $5::jsonb)", [id, to, people[who].id, role, JSON.stringify({ id: nextId() })]);
async function deliver(id: number, store: "shop" | "market", buyer: string, seller?: string) {
  if (store === "shop") {
    for (const to of ["packed", "out_for_delivery", "delivered"]) await move(id, to, "01511000001", "admin");
  } else {
    await move(id, "packed", seller!, "seller");
    await move(id, "out_for_delivery", seller!, "seller");
    await move(id, "delivered", buyer, "buyer");
  }
}
const refund = (id: number) => q("select public.refund_order($1, $2, 'test', $3::jsonb)", [id, people["01511000001"].id, JSON.stringify({ id: nextId() })]);

type Check = { check: string; ok: boolean; problems: { order_id?: number; problem?: string }[] };
const reconcile = async () => (await q("select public.reconciliation() as r")).rows[0] as { r: { all_ok: boolean; checks: Check[] } };

let paidStoreOrder: number;

beforeAll(async () => {
  pg = await freshDb();
  await person("01511000001", "admin");
  const agent = await person("01811000001", "agent");
  const shop = await person("01911000001", "merchant");
  const c1 = await person("01711000001", "customer");
  const c2 = await person("01711000002", "customer");
  await person("01611000001", "seller");
  await q("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
    JSON.stringify({ id: nextId(), product_line: "wallet", txn_type: "float_issue", to_user: agent.id, amount: 500_000, channel: "agent", city: "Dhaka", status: "success" }),
    JSON.stringify([D("SYS-ISSUE", 500_000), C("A-01811000001", 500_000)]),
  ]);
  // wallet and merchant activity, with fees and a settlement
  await walletPay("cash_in", agent, c1, 20_000, 0);
  await walletPay("send", c1, c2, 1_000, 5);
  await walletPay("cash_out", c1, agent, 2_000, 20);
  await walletPay("merchant_pay", c1, shop, 700, 0);
  await walletPay("merchant_pay", c2, shop, 300, 0);
  await q("select public.settle_merchant('01911000001', 600, 1, $1::jsonb, '01911000001')", [JSON.stringify({ id: nextId(), channel: "web" })]);

  // shop orders of every kind
  const tea = (await q("insert into public.products (store, name, bn, category, price, unit, stock) values ('shop', 'Tea', 'x', 'T', 320, 'each', 100) returning id")).rows[0] as { id: number };
  const saree = (await q("insert into public.products (store, seller_id, name, bn, category, price, unit, stock) values ('market', $1, 'Saree', 'x', 'T', 2400, 'each', 100) returning id", [people["01611000001"].id])).rows[0] as { id: number };
  paidStoreOrder = await order("01711000001", tea.id, "shop", "mfs"); // paid, not delivered
  const delivered = await order("01711000001", tea.id, "shop", "mfs");
  await deliver(delivered, "shop", "01711000001");
  const cod = await order("01711000002", tea.id, "shop", "cod");
  await deliver(cod, "shop", "01711000002");
  const codRefunded = await order("01711000002", tea.id, "shop", "cod");
  await deliver(codRefunded, "shop", "01711000002");
  await refund(codRefunded);
  await order("01711000002", tea.id, "shop", "mfs", false); // never paid
  await order("01711000001", saree.id, "market", "mfs"); // paid: in escrow
  const bz = await order("01711000002", saree.id, "market", "mfs");
  await deliver(bz, "market", "01711000002", "01611000001");
  const bzRefunded = await order("01711000001", saree.id, "market", "mfs");
  await deliver(bzRefunded, "market", "01711000001", "01611000001");
  await refund(bzRefunded);
  const bzEarly = await order("01711000002", saree.id, "market", "mfs");
  await refund(bzEarly);
  const bzCod = await order("01711000001", saree.id, "market", "cod");
  await deliver(bzCod, "market", "01711000001", "01611000001");
});

describe("reconciliation", () => {
  it("all ten checks pass on a realistic mix", async () => {
    const { r } = await reconcile();
    expect(r.checks.map((c) => c.check)).toEqual([
      "trial_balance", "fee_income", "mfs_clearing", "payments_match", "escrow",
      "seller_payable", "store_revenue", "bazar_delivery", "cod_clearing", "merchant_takings",
    ]);
    expect(r.checks.filter((c) => !c.ok)).toEqual([]);
    expect(r.all_ok).toBe(true);
  });

  it("a broken link is caught and the order named", async () => {
    await q("update public.orders set txn_id = null where id = $1", [paidStoreOrder]);
    const { r } = await reconcile();
    const pm = r.checks.find((c) => c.check === "payments_match")!;
    expect(r.all_ok).toBe(false);
    expect(pm.ok).toBe(false);
    expect(pm.problems).toEqual([{ order_id: paidStoreOrder, problem: "the order does not point at its checkout" }]);
  });

  it("is not callable by anon or authenticated", async () => {
    const g = await q(
      "select grantee from information_schema.routine_privileges where routine_name = 'reconciliation' and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(g.rows).toEqual([]);
  });
});
