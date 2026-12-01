// Groups 3 + 4, part 2: place_order() and capture_payment() (g3_checkout.sql) on PGlite,
// plus the pricing and the Test MFS test switch.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { SHOP_FEES, priceOrder } from "@/backend/lib/shop/fees";
import { decide } from "@/backend/lib/shop/mock-pay";
import { captureBody, mockPayBody, placeOrderBody } from "@/backend/lib/core/schemas";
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

async function person(wallet: string, role: string, name = "Test " + wallet, city = "Dhaka") {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, $2, $3, $4, 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, name, role, city],
  );
  ids[wallet] = rows[0].id;
}

async function product(store: "shop" | "market", name: string, price: number, stock: number, seller: string | null = null) {
  const { rows } = await pg.query<{ id: number }>(
    `insert into public.products (store, seller_id, name, bn, category, price, unit, stock) values ($1, $2, $3, 'x', 'T', $4, 'each', $5) returning id`,
    [store, seller ? ids[seller] : null, name, price, stock],
  );
  return rows[0].id;
}

const addToBag = (user: string, productId: number, qty: number) =>
  pg.query("select public.bag_set($1, $2, $3, 'add')", [ids[user], productId, qty]);

type Order = { id: number; status: string; subtotal: number; delivery: number; cod_fee: number; commission: number; total: number; seller_id: string | null };
async function place(user: string, store: "shop" | "market", method: "mfs" | "cod", city = "Dhaka") {
  const { rows } = await pg.query<{ o: Order }>("select public.place_order($1, $2, $3, $4, 'House 1, Road 2, Mirpur', 'web', $5::jsonb) as o", [
    ids[user],
    store,
    method,
    city,
    JSON.stringify(SHOP_FEES),
  ]);
  return rows[0].o;
}

let payN = 0;
async function payment(orderId: number, user: string, amount: number, status = "created", approved: number | null = null) {
  const id = "PAY" + "ABCDE".slice(0, 4) + ALPHA[payN++];
  await pg.query("insert into public.payments (id, order_id, payer_id, amount, merchant, status, approved_amount) values ($1, $2, $3, $4, 'SHOP', $5, $6)", [
    id,
    orderId,
    ids[user],
    amount,
    status,
    approved,
  ]);
  return id;
}

type Cap = { status: string; txn_id: string; rule: string | null; reason: string | null; order_status: string };
const capture = async (orderId: number, user: string, paymentId: string) =>
  (await pg.query<{ r: Cap }>("select public.capture_payment($1, $2, $3, $4::jsonb) as r", [orderId, ids[user], paymentId, JSON.stringify({ id: nextId(), channel: "web" })])).rows[0].r;

const balance = async (code: string) =>
  Number((await pg.query<{ balance: string }>("select balance from public.balances where code = $1", [code])).rows[0].balance);
const stockOf = async (id: number) => (await pg.query<{ stock: number }>("select stock from public.products where id = $1", [id])).rows[0].stock;

let tea: number, honey: number, saree: number, lungi: number;

beforeAll(async () => {
  pg = await freshDb();
  await person("01711000001", "customer");
  await person("01711000002", "customer", "Test two", "Sylhet");
  await person("01611000001", "seller", "Tangail Taant Ghar");
  tea = await product("shop", "Sylhet garden tea", 320, 60);
  honey = await product("shop", "Sundarbans honey", 650, 3);
  saree = await product("market", "Half-silk Tangail saree", 4_800, 6, "01611000001");
  lungi = await product("market", "Handloom lungi", 850, 25, "01611000001");
});

describe("place_order", () => {
  let order: Order;

  it("prices a Store MFS order from the database: goods + Dhaka delivery, waiting for payment", async () => {
    await addToBag("01711000001", tea, 2);
    await addToBag("01711000001", honey, 1);
    await addToBag("01711000001", saree, 1); // Bazar bag: must stay untouched
    order = await place("01711000001", "shop", "mfs");
    expect(order).toMatchObject({ id: 50001, status: "pending_payment", subtotal: 1_290, delivery: 60, cod_fee: 0, commission: 0, total: 1_350, seller_id: null });
  });

  it("reserves the stock, copies the items, empties only that bag, logs the event and audit line", async () => {
    expect(await stockOf(tea)).toBe(58);
    expect(await stockOf(honey)).toBe(2);
    const items = await pg.query("select product_id, name, price, qty from public.order_items where order_id = $1 order by product_id", [order.id]);
    expect(items.rows).toEqual([
      { product_id: tea, name: "Sylhet garden tea", price: 320, qty: 2 },
      { product_id: honey, name: "Sundarbans honey", price: 650, qty: 1 },
    ]);
    const bag = await pg.query<{ product_id: number }>("select product_id from public.cart_items where user_id = $1", [ids["01711000001"]]);
    expect(bag.rows.map((r) => r.product_id)).toEqual([saree]);
    const ev = await pg.query("select status, actor from public.order_events where order_id = $1", [order.id]);
    expect(ev.rows).toEqual([{ status: "pending_payment", actor: "01711000001" }]);
    const au = await pg.query<{ detail: string }>("select detail from public.audit_log where order_id = $1 and action = 'order_placed'", [order.id]);
    expect(au.rows[0].detail).toBe("Store order, MFS, Tk 1290 goods + Tk 60 delivery = Tk 1350, Dhaka");
  });

  it("COD outside Dhaka: Tk 120 delivery + Tk 20 COD charge, placed straight away", async () => {
    await addToBag("01711000002", tea, 1);
    const o = await place("01711000002", "shop", "cod", "Sylhet");
    expect(o).toMatchObject({ status: "placed", subtotal: 320, delivery: 120, cod_fee: 20, total: 460 });
  });

  it("a Bazar order has its seller and a 5% commission (taken at release)", async () => {
    await addToBag("01711000001", lungi, 2);
    const o = await place("01711000001", "market", "mfs");
    expect(o).toMatchObject({ status: "pending_payment", subtotal: 6_500, delivery: 60, commission: 325, total: 6_560, seller_id: ids["01611000001"] });
  });

  it("refuses an empty bag", async () => {
    await expect(place("01711000001", "shop", "mfs")).rejects.toThrow(/bag_empty/);
  });

  it("refuses when the stock fell below the bag's quantity, and changes nothing", async () => {
    await addToBag("01711000002", honey, 2);
    await pg.query("update public.products set stock = 1 where id = $1", [honey]); // someone else bought it
    await expect(place("01711000002", "shop", "mfs")).rejects.toThrow(/stock:Sundarbans honey:1/);
    expect(await stockOf(honey)).toBe(1);
    expect((await pg.query("select 1 from public.cart_items where user_id = $1", [ids["01711000002"]])).rows).toHaveLength(1);
  });

  it("refuses a product taken down after it was added", async () => {
    await pg.query("update public.products set stock = 5, active = false where id = $1", [honey]);
    await expect(place("01711000002", "shop", "mfs")).rejects.toThrow(/not_on_sale:Sundarbans honey/);
    await pg.query("update public.products set active = true where id = $1", [honey]);
    await pg.query("delete from public.cart_items where user_id = $1", [ids["01711000002"]]);
  });
});

describe("capture_payment (the only way an MFS order becomes paid)", () => {
  const o = 50001; // the Store order: total Tk 1,350

  it("refuses a payment that has not been paid yet", async () => {
    const p = await payment(o, "01711000001", 1_350);
    await expect(capture(o, "01711000001", p)).rejects.toThrow(/payment_not_decided/);
  });

  it("declined: a failed checkout row, nothing posted, the order still waits; the payment counts once", async () => {
    const p = await payment(o, "01711000001", 1_350, "declined");
    const r = await capture(o, "01711000001", p);
    expect(r).toMatchObject({ status: "failed", rule: null, order_status: "pending_payment" });
    expect((await pg.query("select 1 from public.ledger_entries where txn_id = $1", [r.txn_id])).rows).toHaveLength(0);
    const a = await pg.query("select action from public.audit_log where txn_id = $1", [r.txn_id]);
    expect(a.rows).toEqual([{ action: "payment_failed" }]);
    await expect(capture(o, "01711000001", p)).rejects.toThrow(/payment_used/);
  });

  it("approved Tk 100 short: failed, rule amount_mismatch, nothing posted", async () => {
    const p = await payment(o, "01711000001", 1_350, "authorized", 1_250);
    const r = await capture(o, "01711000001", p);
    expect(r).toMatchObject({ status: "failed", rule: "amount_mismatch", order_status: "pending_payment" });
    const t = await pg.query("select status, rule_name, order_id, txn_type, product_line from public.transactions where id = $1", [r.txn_id]);
    expect(t.rows[0]).toEqual({ status: "failed", rule_name: "amount_mismatch", order_id: o, txn_type: "checkout", product_line: "shop" });
    const a = await pg.query("select action, rule, order_id from public.audit_log where txn_id = $1", [r.txn_id]);
    expect(a.rows).toEqual([{ action: "payment_rejected", rule: "amount_mismatch", order_id: o }]);
  });

  it("another buyer cannot capture this order", async () => {
    const p = await payment(o, "01711000001", 1_350, "authorized", 1_350);
    await expect(capture(o, "01711000002", p)).rejects.toThrow(/order_not_found/);
  });

  it("the full amount: posted (MFS-CLR / SHOP-REV / SHOP-DLV), the order is paid", async () => {
    const before = { clr: await balance("MFS-CLR"), rev: await balance("SHOP-REV"), dlv: await balance("SHOP-DLV") };
    const p = await payment(o, "01711000001", 1_350, "authorized", 1_350);
    const r = await capture(o, "01711000001", p);
    expect(r).toMatchObject({ status: "success", order_status: "paid" });
    expect((await balance("MFS-CLR")) - before.clr).toBe(-1_350);
    expect((await balance("SHOP-REV")) - before.rev).toBe(1_290);
    expect((await balance("SHOP-DLV")) - before.dlv).toBe(60);
    const ord = await pg.query("select status, txn_id from public.orders where id = $1", [o]);
    expect(ord.rows[0]).toEqual({ status: "paid", txn_id: r.txn_id });
    const a = await pg.query("select action from public.audit_log where txn_id = $1 order by id", [r.txn_id]);
    expect(a.rows.map((x) => (x as { action: string }).action)).toEqual(["payment_validated", "order_paid"]);
    const ev = await pg.query<{ status: string }>("select status from public.order_events where order_id = $1 order by id", [o]);
    expect(ev.rows.map((e) => e.status)).toEqual(["pending_payment", "paid"]);
  });

  it("a paid order cannot be paid twice", async () => {
    const p = await payment(o, "01711000001", 1_350, "authorized", 1_350);
    await expect(capture(o, "01711000001", p)).rejects.toThrow(/order_state:paid/);
  });

  it("a Bazar payment goes to ESCROW (the seller is paid on delivery)", async () => {
    const before = await balance("ESCROW");
    const p = await payment(50003, "01711000001", 6_560, "authorized", 6_560);
    const r = await capture(50003, "01711000001", p);
    expect(r.status).toBe("success");
    expect((await balance("ESCROW")) - before).toBe(6_560);
    expect(await balance("S-01611000001")).toBe(0);
  });

  it("the trial balance still balances", async () => {
    const t = await pg.query<{ total_debit: string; total_credit: string }>("select * from public.ledger_totals()");
    expect(t.rows[0].total_debit).toBe(t.rows[0].total_credit);
  });
});

describe("integrity", () => {
  it("a transaction's order_id must be a real order", async () => {
    await expect(
      pg.query("select public.record_transaction($1::jsonb, null, '[]'::jsonb)", [
        JSON.stringify({ id: nextId(), product_line: "shop", txn_type: "checkout", amount: 10, channel: "web", city: "Dhaka", status: "failed", order_id: 99999 }),
      ]),
    ).rejects.toThrow();
  });

  it("an order's total is always subtotal + delivery + COD charge", async () => {
    await expect(pg.query("update public.orders set total = total + 1 where id = 50001")).rejects.toThrow();
  });

  it("seed_reset starts order numbers again at 50001", async () => {
    await pg.query("select public.seed_reset('reset hatbazar test data')");
    await person("01711000009", "customer");
    const p = await product("shop", "Again", 100, 5);
    await addToBag("01711000009", p, 1);
    expect((await place("01711000009", "shop", "cod")).id).toBe(50001);
  });

  it("place_order and capture_payment are not callable by anon or authenticated", async () => {
    const g = await pg.query(
      "select grantee from information_schema.routine_privileges where routine_name in ('place_order', 'capture_payment') and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(g.rows).toEqual([]);
  });
});

describe("pricing, test switch, bodies", () => {
  it("prices like the database", () => {
    expect(priceOrder("shop", "mfs", "Dhaka", 1_290)).toEqual({ subtotal: 1_290, delivery: 60, cod_fee: 0, total: 1_350, commission: 0 });
    expect(priceOrder("shop", "cod", "Sylhet", 320)).toEqual({ subtotal: 320, delivery: 120, cod_fee: 20, total: 460, commission: 0 });
    expect(priceOrder("market", "mfs", "Dhaka", 6_500).commission).toBe(325);
  });

  it("Test MFS test switch", () => {
    expect(decide(1_350, "normal")).toMatchObject({ status: "authorized", approved_amount: 1_350 });
    expect(decide(1_350, "short")).toMatchObject({ status: "authorized", approved_amount: 1_250 });
    expect(decide(1_350, "decline")).toMatchObject({ status: "declined", approved_amount: null });
  });

  it("bodies", () => {
    expect(placeOrderBody.safeParse({ store: "shop", method: "mfs", address: "short" }).success).toBe(false);
    expect(placeOrderBody.parse({ store: "market", method: "cod", city: "Sylhet", address: "  Zindabazar, Sylhet 3100  " }).address).toBe("Zindabazar, Sylhet 3100");
    expect(captureBody.parse({ payment_id: "pay7kx2a" }).payment_id).toBe("PAY7KX2A");
    expect(captureBody.safeParse({ payment_id: "PAY0OOOO" }).success).toBe(false);
    expect(mockPayBody.parse({ msisdn: "01700000000", pin: "1111" }).mode).toBe("normal");
  });
});
