// Groups 3 + 4, part 3: advance_order(), cancel_order(), refund_order() (g3_order_states.sql) on PGlite.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { SHOP_FEES } from "@/backend/lib/shop/fees";
import { advanceBody, refundBody } from "@/backend/lib/core/schemas";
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
const payId = () => "PAYAAA" + ALPHA[Math.floor(payN / 32)] + ALPHA[payN++ % 32];

async function person(wallet: string, role: string, name = "Test " + wallet) {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, $2, $3, 'Dhaka', 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, name, role],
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

type Order = { id: number; status: string; subtotal: number; delivery: number; cod_fee: number; commission: number; total: number };
/** Bag → order. MFS orders are paid in full through capture_payment(). */
async function order(buyer: string, productId: number, qty: number, store: "shop" | "market", method: "mfs" | "cod", pay = true): Promise<Order> {
  await pg.query("select public.bag_set($1, $2, $3, 'add')", [ids[buyer], productId, qty]);
  const o = (await pg.query<{ o: Order }>("select public.place_order($1, $2, $3, 'Dhaka', 'House 1, Road 2, Mirpur', 'web', $4::jsonb) as o", [ids[buyer], store, method, JSON.stringify(SHOP_FEES)])).rows[0].o;
  if (method === "mfs" && pay) {
    const p = payId();
    await pg.query("insert into public.payments (id, order_id, payer_id, amount, merchant, status, approved_amount) values ($1, $2, $3, $4, 'SHOP', 'authorized', $4)", [p, o.id, ids[buyer], o.total]);
    await pg.query("select public.capture_payment($1, $2, $3, $4::jsonb)", [o.id, ids[buyer], p, JSON.stringify({ id: nextId() })]);
  }
  return o;
}

type Moved = { order_id: number; status: string; txn_id: string | null };
const advance = async (o: number, to: string, user: string, role: string) =>
  (await pg.query<{ r: Moved }>("select public.advance_order($1, $2, $3, $4, $5::jsonb) as r", [o, to, ids[user], role, JSON.stringify({ id: nextId() })])).rows[0].r;
const cancel = async (o: number, user: string, role: string) =>
  (await pg.query<{ r: { status: string } }>("select public.cancel_order($1, $2, $3, 'test') as r", [o, ids[user], role])).rows[0].r;
const refund = async (o: number) =>
  (await pg.query<{ r: { status: string; txn_id: string } }>("select public.refund_order($1, $2, 'damaged in transit', $3::jsonb) as r", [o, ids["01511000001"], JSON.stringify({ id: nextId() })])).rows[0].r;

const balance = async (code: string) =>
  Number((await pg.query<{ balance: string }>("select balance from public.balances where code = $1", [code])).rows[0].balance);
const snap = async (...codes: string[]) => Object.fromEntries(await Promise.all(codes.map(async (c) => [c, await balance(c)])));
const diff = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries(Object.keys(a).map((k) => [k, b[k] - a[k]]));
const stockOf = async (id: number) => (await pg.query<{ stock: number }>("select stock from public.products where id = $1", [id])).rows[0].stock;
const statusOf = async (id: number) => (await pg.query<{ status: string }>("select status from public.orders where id = $1", [id])).rows[0].status;
const txn = async (id: string) =>
  (await pg.query<{ txn_type: string; amount: number; fee: number; delivery: number; method: string; product_line: string; order_id: number }>(
    "select txn_type, amount, fee, delivery, method, product_line, order_id from public.transactions where id = $1",
    [id],
  )).rows[0];

let tea: number, saree: number, rug: number;
const S1 = "S-01611000001";

beforeAll(async () => {
  pg = await freshDb();
  await person("01511000001", "admin", "Ops Desk");
  await person("01711000001", "customer");
  await person("01711000002", "customer");
  await person("01611000001", "seller", "Tangail Taant Ghar");
  await person("01611000002", "seller", "Rangpur Shotoronji House");
  tea = await product("shop", 320, 100);
  saree = await product("market", 2_400, 20, "01611000001");
  rug = await product("market", 3_200, 10, "01611000002");
});

describe("Store order (MFS): the ops desk moves it; nothing new posts on delivery", () => {
  let o: Order;
  it("paid → packed → out_for_delivery → delivered, one step at a time", async () => {
    o = await order("01711000001", tea, 2, "shop", "mfs");
    expect(await statusOf(o.id)).toBe("paid");
    await expect(advance(o.id, "out_for_delivery", "01511000001", "admin")).rejects.toThrow(/bad_move:paid:packed/);
    expect((await advance(o.id, "packed", "01511000001", "admin")).status).toBe("packed");
    expect((await advance(o.id, "out_for_delivery", "01511000001", "admin")).status).toBe("out_for_delivery");
    const before = await snap("MFS-CLR", "SHOP-REV", "SHOP-DLV");
    const r = await advance(o.id, "delivered", "01511000001", "admin");
    expect(r).toEqual({ order_id: o.id, status: "delivered", txn_id: null });
    expect(await snap("MFS-CLR", "SHOP-REV", "SHOP-DLV")).toEqual(before);
    await expect(advance(o.id, "delivered", "01511000001", "admin")).rejects.toThrow(/bad_move:delivered:none/);
  });

  it("a seller cannot see a Store order, the buyer cannot mark it delivered", async () => {
    const o2 = await order("01711000001", tea, 1, "shop", "mfs");
    await expect(advance(o2.id, "packed", "01611000001", "seller")).rejects.toThrow(/order_not_found/);
    await advance(o2.id, "packed", "01511000001", "admin");
    await advance(o2.id, "out_for_delivery", "01511000001", "admin");
    await expect(advance(o2.id, "delivered", "01711000001", "buyer")).rejects.toThrow(/not_allowed:buyer/);
  });

  it("history and audit lines for each step", async () => {
    const ev = await pg.query<{ status: string }>("select status from public.order_events where order_id = $1 order by id", [o.id]);
    expect(ev.rows.map((e) => e.status)).toEqual(["pending_payment", "paid", "packed", "out_for_delivery", "delivered"]);
    const au = await pg.query<{ action: string }>("select action from public.audit_log where order_id = $1 and action like 'order_%' order by id", [o.id]);
    expect(au.rows.map((a) => a.action)).toEqual(["order_placed", "order_paid", "order_packed", "order_out_for_delivery", "order_delivered"]);
  });

  it("refund after delivery: the reverse posts, stock comes back, the order is refunded", async () => {
    const before = await snap("MFS-CLR", "SHOP-REV", "SHOP-DLV");
    const stock = await stockOf(tea);
    const r = await refund(o.id);
    expect(r.status).toBe("refunded");
    expect(diff(before, await snap("MFS-CLR", "SHOP-REV", "SHOP-DLV"))).toEqual({ "MFS-CLR": 700, "SHOP-REV": -640, "SHOP-DLV": -60 });
    expect(await txn(r.txn_id)).toMatchObject({ txn_type: "refund", amount: 700, fee: 0, product_line: "shop", order_id: o.id });
    expect(await stockOf(tea)).toBe(stock + 2);
    await expect(refund(o.id)).rejects.toThrow(/cannot_refund:refunded:mfs/);
  });
});

describe("Store order (COD): the courier's cash posts on delivery", () => {
  let o: Order;
  it("placed → … → delivered posts cod_collected: COD-CLR / SHOP-REV / SHOP-DLV / SYS-FEE", async () => {
    o = await order("01711000002", tea, 1, "shop", "cod");
    expect(o).toMatchObject({ status: "placed", total: 400, cod_fee: 20 });
    await expect(refund(o.id)).rejects.toThrow(/cannot_refund:placed:cod/); // no money moved yet
    await advance(o.id, "packed", "01511000001", "admin");
    await advance(o.id, "out_for_delivery", "01511000001", "admin");
    const before = await snap("COD-CLR", "SHOP-REV", "SHOP-DLV", "SYS-FEE");
    const r = await advance(o.id, "delivered", "01511000001", "admin");
    expect(diff(before, await snap("COD-CLR", "SHOP-REV", "SHOP-DLV", "SYS-FEE"))).toEqual({ "COD-CLR": -400, "SHOP-REV": 320, "SHOP-DLV": 60, "SYS-FEE": 20 });
    expect(await txn(r.txn_id!)).toMatchObject({ txn_type: "cod_collected", amount: 400, fee: 20, delivery: 60, method: "cod" });
  });

  it("refund after delivery gives back the COD charge too (fee_tk is minus the charge)", async () => {
    const before = await snap("MFS-CLR", "SHOP-REV", "SHOP-DLV", "SYS-FEE");
    const r = await refund(o.id);
    expect(diff(before, await snap("MFS-CLR", "SHOP-REV", "SHOP-DLV", "SYS-FEE"))).toEqual({ "MFS-CLR": 400, "SHOP-REV": -320, "SHOP-DLV": -60, "SYS-FEE": -20 });
    expect((await txn(r.txn_id)).fee).toBe(-20);
  });
});

describe("Bazar order (MFS): seller packs and sends, the buyer confirms, escrow goes to the seller", () => {
  let o: Order;
  it("the seller moves their own order, but not to delivered; another seller cannot see it", async () => {
    o = await order("01711000001", saree, 2, "market", "mfs");
    expect(o).toMatchObject({ subtotal: 4_800, commission: 240, total: 4_860 });
    await expect(advance(o.id, "packed", "01611000002", "seller")).rejects.toThrow(/order_not_found/);
    await advance(o.id, "packed", "01611000001", "seller");
    await advance(o.id, "out_for_delivery", "01611000001", "seller");
    await expect(advance(o.id, "delivered", "01611000001", "seller")).rejects.toThrow(/not_allowed:seller_delivered/);
    await expect(advance(o.id, "delivered", "01711000002", "buyer")).rejects.toThrow(/order_not_found/); // not their order
  });

  it("'I received it': ESCROW → seller Tk 4,560, commission Tk 240, delivery Tk 60", async () => {
    const before = await snap("ESCROW", S1, "SYS-FEE", "MKT-DLV");
    const r = await advance(o.id, "delivered", "01711000001", "buyer");
    expect(diff(before, await snap("ESCROW", S1, "SYS-FEE", "MKT-DLV"))).toEqual({ ESCROW: -4_860, [S1]: 4_560, "SYS-FEE": 240, "MKT-DLV": 60 });
    expect(await txn(r.txn_id!)).toMatchObject({ txn_type: "escrow_release", amount: 4_860, fee: 240, product_line: "market" });
    const ev = await pg.query<{ note: string }>("select note from public.order_events where order_id = $1 order by id desc limit 1", [o.id]);
    expect(ev.rows[0].note).toBe("buyer confirmed: received");
  });

  it("refund after delivery takes it back from the seller, commission and delivery", async () => {
    const before = await snap("MFS-CLR", S1, "SYS-FEE", "MKT-DLV");
    const r = await refund(o.id);
    expect(diff(before, await snap("MFS-CLR", S1, "SYS-FEE", "MKT-DLV"))).toEqual({ "MFS-CLR": 4_860, [S1]: -4_560, "SYS-FEE": -240, "MKT-DLV": -60 });
    expect((await txn(r.txn_id)).fee).toBe(-240);
  });

  it("refund before delivery comes straight out of escrow; the seller gets nothing", async () => {
    const o2 = await order("01711000002", rug, 1, "market", "mfs");
    await advance(o2.id, "packed", "01611000002", "seller");
    const before = await snap("MFS-CLR", "ESCROW", "S-01611000002");
    await refund(o2.id);
    expect(diff(before, await snap("MFS-CLR", "ESCROW", "S-01611000002"))).toEqual({ "MFS-CLR": 3_260, ESCROW: -3_260, "S-01611000002": 0 });
  });
});

describe("Bazar order (COD)", () => {
  it("delivered: COD-CLR → seller, commission + COD charge, delivery", async () => {
    const o = await order("01711000002", saree, 1, "market", "cod");
    expect(o).toMatchObject({ subtotal: 2_400, commission: 120, cod_fee: 20, total: 2_480 });
    await advance(o.id, "packed", "01611000001", "seller");
    await advance(o.id, "out_for_delivery", "01611000001", "seller");
    const before = await snap("COD-CLR", S1, "SYS-FEE", "MKT-DLV");
    const r = await advance(o.id, "delivered", "01711000002", "buyer");
    expect(diff(before, await snap("COD-CLR", S1, "SYS-FEE", "MKT-DLV"))).toEqual({ "COD-CLR": -2_480, [S1]: 2_280, "SYS-FEE": 140, "MKT-DLV": 60 });
    expect(await txn(r.txn_id!)).toMatchObject({ txn_type: "cod_collected", fee: 140, method: "cod" });
  });
});

describe("cancel (only while no money has moved; stock comes back)", () => {
  it("the buyer cancels an order waiting for payment", async () => {
    const stock = await stockOf(tea);
    const o = await order("01711000001", tea, 3, "shop", "mfs", false);
    expect(await stockOf(tea)).toBe(stock - 3);
    expect((await cancel(o.id, "01711000001", "buyer")).status).toBe("cancelled");
    expect(await stockOf(tea)).toBe(stock);
    await expect(cancel(o.id, "01711000001", "buyer")).rejects.toThrow(/cannot_cancel:cancelled/);
  });

  it("another buyer cannot cancel it", async () => {
    const o = await order("01711000001", tea, 1, "shop", "cod");
    await expect(cancel(o.id, "01711000002", "buyer")).rejects.toThrow(/order_not_found/);
    expect((await cancel(o.id, "01711000001", "buyer")).status).toBe("cancelled");
  });

  it("a paid order cannot be cancelled (it is refunded instead)", async () => {
    const o = await order("01711000001", tea, 1, "shop", "mfs");
    await expect(cancel(o.id, "01711000001", "buyer")).rejects.toThrow(/cannot_cancel:paid:mfs/);
    await expect(cancel(o.id, "01511000001", "admin")).rejects.toThrow(/cannot_cancel:paid:mfs/);
  });

  it("COD out for delivery: the buyer cannot, the ops desk can (refused at the door)", async () => {
    const o = await order("01711000002", tea, 1, "shop", "cod");
    await advance(o.id, "packed", "01511000001", "admin");
    await advance(o.id, "out_for_delivery", "01511000001", "admin");
    await expect(cancel(o.id, "01711000002", "buyer")).rejects.toThrow(/cannot_cancel:out_for_delivery:cod/);
    expect((await cancel(o.id, "01511000001", "admin")).status).toBe("cancelled");
  });
});

describe("the books", () => {
  it("trial balance balances, and escrow equals the Bazar MFS orders not yet delivered", async () => {
    const open = await order("01711000001", saree, 1, "market", "mfs"); // paid, still in escrow
    const t = await pg.query<{ total_debit: string; total_credit: string }>("select * from public.ledger_totals()");
    expect(t.rows[0].total_debit).toBe(t.rows[0].total_credit);
    const e = await pg.query<{ s: string }>(
      "select coalesce(sum(total), 0) as s from public.orders where store = 'market' and method = 'mfs' and status in ('paid', 'packed', 'out_for_delivery')",
    );
    expect(await balance("ESCROW")).toBe(Number(e.rows[0].s));
    expect(Number(e.rows[0].s)).toBe(open.total);
  });

  it("the new functions are not callable by anon or authenticated", async () => {
    const g = await pg.query(
      "select grantee from information_schema.routine_privileges where routine_name in ('advance_order', 'cancel_order', 'refund_order', 'order_return_stock', 'nonzero_entries') and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(g.rows).toEqual([]);
  });

  it("bodies", () => {
    expect(advanceBody.safeParse({ to: "shipped" }).success).toBe(false);
    expect(refundBody.safeParse({ reason: "no" }).success).toBe(false);
    expect(refundBody.parse({ reason: "  damaged in transit " }).reason).toBe("damaged in transit");
  });
});
