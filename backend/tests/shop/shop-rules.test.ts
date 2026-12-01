// Groups 3 + 4, part 5: high_cod and checkout_velocity (g3_shop_rules.sql) on PGlite, and the ops
// desk releasing / rejecting shop holds through the shared release_hold() / reject_hold().
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { SHOP_FEES } from "@/backend/lib/shop/fees";
import { SHOP_LIMITS, SHOP_RULES, SHOP_RULES_DB } from "@/backend/lib/shop/rules";
import { freshDb } from "../helpers/pg";

let pg: PGlite;
const ids: Record<string, string> = {};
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
const payId = () => "PAYBB" + ALPHA[Math.floor(payN / 1024) % 32] + ALPHA[Math.floor(payN / 32) % 32] + ALPHA[payN++ % 32];

async function person(wallet: string, role: string) {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, 'Test ' || $1, $2, 'Dhaka', 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, role],
  );
  ids[wallet] = rows[0].id;
}
async function product(store: "shop" | "market", price: number, stock: number, seller: string | null = null) {
  const { rows } = await pg.query<{ id: number }>(
    `insert into public.products (store, seller_id, name, bn, category, price, unit, stock) values ($1, $2, 'Item', 'x', 'T', $3, 'each', $4) returning id`,
    [store, seller ? ids[seller] : null, price, stock],
  );
  return rows[0].id;
}

type Order = { id: number; status: string; total: number };
async function place(buyer: string, productId: number, qty: number, store: "shop" | "market", method: "mfs" | "cod") {
  await pg.query("select public.bag_set($1, $2, $3, 'add')", [ids[buyer], productId, qty]);
  return (
    await pg.query<{ o: Order }>("select public.place_order($1, $2, $3, 'Dhaka', 'House 1, Road 2, Mirpur', 'web', $4::jsonb, null, $5::jsonb, $6) as o", [
      ids[buyer],
      store,
      method,
      JSON.stringify(SHOP_FEES),
      JSON.stringify(SHOP_RULES_DB),
      nextId(),
    ])
  ).rows[0].o;
}
async function payment(orderId: number, buyer: string, amount: number) {
  const id = payId();
  await pg.query("insert into public.payments (id, order_id, payer_id, amount, merchant, status, approved_amount) values ($1, $2, $3, $4, 'SHOP', 'authorized', $4)", [id, orderId, ids[buyer], amount]);
  return id;
}
type Cap = { status: string; txn_id: string; rule: string | null; order_status: string };
const capture = async (orderId: number, buyer: string, paymentId: string) =>
  (
    await pg.query<{ r: Cap }>("select public.capture_payment($1, $2, $3, $4::jsonb, $5::jsonb) as r", [
      orderId,
      ids[buyer],
      paymentId,
      JSON.stringify({ id: nextId(), channel: "web" }),
      JSON.stringify(SHOP_RULES_DB),
    ])
  ).rows[0].r;

const balance = async (code: string) =>
  Number((await pg.query<{ balance: string }>("select balance from public.balances where code = $1", [code])).rows[0].balance);
const statusOf = async (id: number) => (await pg.query<{ status: string }>("select status from public.orders where id = $1", [id])).rows[0].status;
const stockOf = async (id: number) => (await pg.query<{ stock: number }>("select stock from public.products where id = $1", [id])).rows[0].stock;
const heldRow = async (orderId: number) =>
  (await pg.query<{ id: string; status: string; rule_name: string; method: string; pending: unknown[] }>(
    "select id, status, rule_name, method, pending from public.transactions where order_id = $1 and txn_type = 'checkout' order by created_at desc limit 1",
    [orderId],
  )).rows[0];

let tea: number, chair: number;

beforeAll(async () => {
  pg = await freshDb();
  await person("01511000001", "admin");
  await person("01711000001", "customer");
  await person("01711000002", "customer");
  await person("01611000004", "seller");
  tea = await product("shop", 320, 200);
  chair = await product("market", 6_500, 10, "01611000004");
});

describe("high_cod (hold a large cash-on-delivery order)", () => {
  it("a COD order at or under Tk 5,000 is placed as usual, with no checkout row", async () => {
    const o = await place("01711000001", tea, 15, "shop", "cod"); // 4,800 + 60 + 20 = 4,880
    expect(o).toMatchObject({ status: "placed", total: 4_880 });
    expect(await heldRow(o.id)).toBeUndefined();
  });

  it("the cane armchair COD (Tk 6,580) is held: a held checkout row, no money, an audit line", async () => {
    const stock = await stockOf(chair);
    const o = await place("01711000001", chair, 1, "market", "cod");
    expect(o).toMatchObject({ status: "held", total: 6_580 });
    expect(await stockOf(chair)).toBe(stock - 1); // reserved while held
    const t = await heldRow(o.id);
    expect(t).toMatchObject({ status: "held", rule_name: "high_cod", method: "cod", pending: [] });
    const a = await pg.query<{ actor: string; rule: string; detail: string }>("select actor, rule, detail from public.audit_log where txn_id = $1", [t.id]);
    expect(a.rows).toEqual([{ actor: "01711000001", rule: "high_cod", detail: "cash-on-delivery order Tk 6580 is over the Tk 5000 limit" }]);
  });

  it("an MFS order of the same size is not held (high_cod is for cash on delivery)", async () => {
    const o = await place("01711000002", chair, 1, "market", "mfs");
    expect(o.status).toBe("pending_payment");
  });

  it("released: the order is placed, the row success, nothing posts", async () => {
    const o = await place("01711000002", chair, 1, "market", "cod");
    const t = await heldRow(o.id);
    const before = (await pg.query<{ n: number }>("select count(*)::int as n from public.ledger_entries")).rows[0].n;
    await pg.query("select public.release_hold($1, '01511000001')", [t.id]);
    expect(await statusOf(o.id)).toBe("placed");
    expect((await heldRow(o.id)).status).toBe("success");
    expect((await pg.query<{ n: number }>("select count(*)::int as n from public.ledger_entries")).rows[0].n).toBe(before);
    const ev = await pg.query<{ status: string; note: string }>("select status, note from public.order_events where order_id = $1 order by id", [o.id]);
    expect(ev.rows.map((e) => e.status)).toEqual(["held", "placed"]);
    expect(ev.rows[1].note).toBe("released by the ops desk (rule high_cod)");
  });

  it("rejected: the order is cancelled, the stock comes back, the row failed", async () => {
    const stock = await stockOf(chair);
    const o = await place("01711000001", chair, 1, "market", "cod");
    await pg.query("select public.reject_hold($1, '01511000001', 'buyer unreachable')", [(await heldRow(o.id)).id]);
    expect(await statusOf(o.id)).toBe("cancelled");
    expect(await stockOf(chair)).toBe(stock);
    expect((await heldRow(o.id)).status).toBe("failed");
  });
});

describe("checkout_velocity (hold the 6th payment attempt in 10 minutes)", () => {
  let o: Order;
  it("5 earlier attempts by the buyer: this checkout is held with its entries stored; nothing posts", async () => {
    o = await place("01711000002", tea, 1, "shop", "mfs");
    for (let i = 0; i < 5; i++) await payment(o.id, "01711000002", 1); // five earlier attempts (wrong amounts, never captured)
    const p = await payment(o.id, "01711000002", o.total);
    const before = await balance("SHOP-REV");
    const r = await capture(o.id, "01711000002", p);
    expect(r).toMatchObject({ status: "held", rule: "checkout_velocity", order_status: "held" });
    expect(await balance("SHOP-REV")).toBe(before);
    const t = await heldRow(o.id);
    expect(t.pending).toHaveLength(3); // MFS-CLR, SHOP-REV, SHOP-DLV waiting
    const a = await pg.query<{ detail: string }>("select detail from public.audit_log where txn_id = $1 and action = 'hold_placed'", [t.id]);
    expect(a.rows[0].detail).toBe("6 payment attempts in 10 minutes (limit 5)");
  });

  it("released: the stored entries post and the order is paid", async () => {
    const t = await heldRow(o.id);
    const before = await balance("SHOP-REV");
    await pg.query("select public.release_hold($1, '01511000001')", [t.id]);
    expect((await balance("SHOP-REV")) - before).toBe(320);
    const ord = await pg.query("select status, txn_id from public.orders where id = $1", [o.id]);
    expect(ord.rows[0]).toEqual({ status: "paid", txn_id: t.id });
  });

  it("rejected: nothing posts, the order is cancelled and its stock returned", async () => {
    const o2 = await place("01711000002", tea, 2, "shop", "mfs");
    const stock = await stockOf(tea);
    const r = await capture(o2.id, "01711000002", await payment(o2.id, "01711000002", o2.total)); // still within the window
    expect(r.status).toBe("held");
    await pg.query("select public.reject_hold($1, '01511000001', 'card testing pattern')", [r.txn_id]);
    expect(await statusOf(o2.id)).toBe("cancelled");
    expect(await stockOf(tea)).toBe(stock + 2);
  });

  it("another buyer with few attempts is not held", async () => {
    const o3 = await place("01711000001", tea, 1, "shop", "mfs");
    const r = await capture(o3.id, "01711000001", await payment(o3.id, "01711000001", o3.total));
    expect(r).toMatchObject({ status: "success", order_status: "paid" });
  });

  it("a held order cannot be moved, cancelled by the buyer, or refunded", async () => {
    const o4 = await place("01711000001", chair, 1, "market", "cod"); // high_cod hold
    await expect(pg.query("select public.advance_order($1, 'packed', $2, 'admin', $3::jsonb)", [o4.id, ids["01511000001"], JSON.stringify({ id: nextId() })])).rejects.toThrow(/bad_move:held/);
    await expect(pg.query("select public.cancel_order($1, $2, 'buyer', null)", [o4.id, ids["01711000001"]])).rejects.toThrow(/cannot_cancel:held/);
    await expect(pg.query("select public.refund_order($1, $2, 'x', $3::jsonb)", [o4.id, ids["01511000001"], JSON.stringify({ id: nextId() })])).rejects.toThrow(/cannot_refund:held/);
  });
});

describe("wallet holds are unchanged, and the books balance", () => {
  it("trial balance balances", async () => {
    const t = await pg.query<{ total_debit: string; total_credit: string }>("select * from public.ledger_totals()");
    expect(t.rows[0].total_debit).toBe(t.rows[0].total_credit);
  });

  it("the thresholds and rule list", () => {
    expect(SHOP_LIMITS.high_cod.above).toBe(5_000);
    expect(SHOP_RULES_DB).toEqual({ high_cod_above: 5_000, velocity_max_attempts: 5, velocity_window_minutes: 10 });
    expect(SHOP_RULES.map((r) => r.name)).toEqual(["amount_mismatch", "checkout_velocity", "high_cod"]);
  });

  it("the new functions are not callable by anon or authenticated", async () => {
    const g = await pg.query(
      "select grantee from information_schema.routine_privileges where routine_name in ('place_order', 'capture_payment', 'release_hold', 'reject_hold') and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(g.rows).toEqual([]);
  });
});
