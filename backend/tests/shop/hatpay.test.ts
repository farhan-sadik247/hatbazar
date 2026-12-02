// Groups 3 + 4, part 7: paying a Store or Bazar order from the buyer's HatPay wallet
// (pay_order_hatpay(), g3_hatpay_checkout.sql) on PGlite: postings, not enough balance,
// checkout_velocity across both methods, refund back to the wallet, and reconciliation.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { C, D } from "@/backend/lib/core/ledger-rules";
import { hatpayPayBody, placeOrderBody } from "@/backend/lib/core/schemas";
import { SHOP_FEES, priceOrder } from "@/backend/lib/shop/fees";
import { SHOP_RULES_DB } from "@/backend/lib/shop/rules";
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

const ADMIN = "01511000001";
const AGENT = "01811000001";
const SELLER = "01611000001";

async function person(wallet: string, role: string, name = "Test " + wallet) {
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, $2, $3, 'Dhaka', 'full', null, true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
    [wallet, name, role],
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

const addToBag = (user: string, productId: number, qty: number) => pg.query("select public.bag_set($1, $2, $3, 'add')", [ids[user], productId, qty]);

/** Agent cash-in straight through record_transaction (no rules apply to cash-in). */
async function cashIn(to: string, amount: number) {
  await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
    JSON.stringify({ id: nextId(), product_line: "wallet", txn_type: "cash_in", from_user: ids[AGENT], to_user: ids[to], amount, channel: "agent", city: "Dhaka", status: "success" }),
    JSON.stringify([D(`A-${AGENT}`, amount), C(`W-${to}`, amount)]),
  ]);
}

type Order = { id: number; status: string; method: string; subtotal: number; delivery: number; cod_fee: number; total: number };
async function place(user: string, store: "shop" | "market", method: "mfs" | "cod" | "hatpay") {
  const { rows } = await pg.query<{ o: Order }>(
    "select public.place_order($1, $2, $3, 'Dhaka', 'House 1, Road 2, Mirpur', 'web', $4::jsonb, null, $5::jsonb, $6) as o",
    [ids[user], store, method, JSON.stringify(SHOP_FEES), JSON.stringify(SHOP_RULES_DB), nextId()],
  );
  return rows[0].o;
}

type Paid = { status: string; txn_id: string; rule: string | null; reason: string | null; order_status: string };
const pay = async (orderId: number, user: string) =>
  (
    await pg.query<{ r: Paid }>("select public.pay_order_hatpay($1, $2, $3::jsonb, $4::jsonb) as r", [
      orderId,
      ids[user],
      JSON.stringify({ id: nextId(), channel: "web", device: "test-phone" }),
      JSON.stringify(SHOP_RULES_DB),
    ])
  ).rows[0].r;

const balance = async (code: string) =>
  Number((await pg.query<{ balance: string }>("select coalesce((select balance from public.balances where code = $1), 0) as balance", [code])).rows[0].balance);
const orderOf = async (id: number) =>
  (await pg.query<{ status: string; txn_id: string | null }>("select status, txn_id from public.orders where id = $1", [id])).rows[0];
const auditFor = async (txnId: string) =>
  (await pg.query<{ action: string; rule: string | null }>("select action, rule from public.audit_log where txn_id = $1 order by id", [txnId])).rows;
const linesFor = async (txnId: string) =>
  (await pg.query<{ account: string; debit: number; credit: number }>("select account, debit, credit from public.ledger_entries where txn_id = $1 order by id", [txnId])).rows;
const stockOf = async (id: number) => (await pg.query<{ stock: number }>("select stock from public.products where id = $1", [id])).rows[0].stock;

let tea: number, saree: number;

beforeAll(async () => {
  pg = await freshDb();
  await person(ADMIN, "admin", "Ops Desk");
  await person(AGENT, "agent");
  await pg.query("select public.record_transaction($1::jsonb, $2::jsonb, '[]'::jsonb)", [
    JSON.stringify({ id: nextId(), product_line: "wallet", txn_type: "float_issue", to_user: ids[AGENT], amount: 1_000_000, channel: "agent", city: "Dhaka", status: "success" }),
    JSON.stringify([D("SYS-ISSUE", 1_000_000), C(`A-${AGENT}`, 1_000_000)]),
  ]);
  await person(SELLER, "seller", "Tangail Taant Ghar");
  for (const w of ["01711000001", "01711000002", "01711000003", "01711000004", "01711000005", "01711000006"]) await person(w, "customer");
  tea = await product("shop", "Sylhet garden tea", 320, 100);
  saree = await product("market", "Half-silk Tangail saree", 4_800, 20, SELLER);
});

describe("placing a HatPay order", () => {
  it("waits for payment like an MFS order: no COD charge, nothing posted yet", async () => {
    await addToBag("01711000001", tea, 2);
    const o = await place("01711000001", "shop", "hatpay");
    expect(o).toMatchObject({ status: "pending_payment", method: "hatpay", subtotal: 640, delivery: 60, cod_fee: 0, total: 700 });
    const ev = await pg.query("select status, note from public.order_events where order_id = $1", [o.id]);
    expect(ev.rows).toEqual([{ status: "pending_payment", note: "waiting for payment from the HatPay wallet" }]);
    const au = await pg.query<{ detail: string }>("select detail from public.audit_log where order_id = $1 and action = 'order_placed'", [o.id]);
    expect(au.rows[0].detail).toBe("Store order, HATPAY, Tk 640 goods + Tk 60 delivery = Tk 700, Dhaka");
    expect((await pg.query("select 1 from public.transactions where order_id = $1", [o.id])).rows).toHaveLength(0);
  });
});

describe("pay_order_hatpay (the only way a HatPay order becomes paid)", () => {
  let store: Order;

  it("not enough balance: a failed checkout row, nothing posted, the order still waits", async () => {
    store = (await pg.query<Order>("select * from public.orders where buyer_id = $1 and method = 'hatpay'", [ids["01711000001"]])).rows[0];
    const r = await pay(store.id, "01711000001");
    expect(r).toMatchObject({ status: "failed", rule: null, order_status: "pending_payment" });
    expect(r.reason).toMatch(/Not enough balance in your HatPay wallet/);
    expect(await linesFor(r.txn_id)).toEqual([]);
    expect(await auditFor(r.txn_id)).toEqual([
      { action: "checkout_attempt", rule: null },
      { action: "checkout_refused", rule: null },
    ]);
    const t = await pg.query("select method, status, device from public.transactions where id = $1", [r.txn_id]);
    expect(t.rows[0]).toEqual({ method: "hatpay", status: "failed", device: "test-phone" });
    expect((await orderOf(store.id)).status).toBe("pending_payment");
  });

  it("another buyer cannot pay this order", async () => {
    await expect(pay(store.id, "01711000002")).rejects.toThrow(/order_not_found/);
  });

  it("enough balance: W-<buyer> pays SHOP-REV and SHOP-DLV, MFS-CLR untouched, the order is paid", async () => {
    await cashIn("01711000001", 5_000);
    const mfsBefore = await balance("MFS-CLR");
    const r = await pay(store.id, "01711000001");
    expect(r).toMatchObject({ status: "success", order_status: "paid" });
    expect(await linesFor(r.txn_id)).toEqual([
      { account: "W-01711000001", debit: 700, credit: 0 },
      { account: "SHOP-REV", debit: 0, credit: 640 },
      { account: "SHOP-DLV", debit: 0, credit: 60 },
    ]);
    expect(await balance("W-01711000001")).toBe(4_300);
    expect(await balance("MFS-CLR")).toBe(mfsBefore);
    expect(await orderOf(store.id)).toEqual({ status: "paid", txn_id: r.txn_id });
    expect(await auditFor(r.txn_id)).toEqual([
      { action: "checkout_attempt", rule: null },
      { action: "checkout_posted", rule: null },
      { action: "order_paid", rule: null },
    ]);
  });

  it("a paid order cannot be paid twice", async () => {
    await expect(pay(store.id, "01711000001")).rejects.toThrow(/order_state:paid/);
  });

  it("an MFS or COD order cannot be paid from the wallet", async () => {
    await addToBag("01711000001", tea, 1);
    const mfs = await place("01711000001", "shop", "mfs");
    await expect(pay(mfs.id, "01711000001")).rejects.toThrow(/not_hatpay:mfs/);
    await addToBag("01711000001", tea, 1);
    const cod = await place("01711000001", "shop", "cod");
    await expect(pay(cod.id, "01711000001")).rejects.toThrow(/not_hatpay:cod/);
  });

  it("the refund goes back to the buyer's wallet, not through the MFS; stock goes back", async () => {
    const mfsBefore = await balance("MFS-CLR");
    const stockBefore = await stockOf(tea);
    const { rows } = await pg.query<{ r: { status: string; txn_id: string } }>("select public.refund_order($1, $2, 'changed my mind', $3::jsonb) as r", [
      store.id,
      ids[ADMIN],
      JSON.stringify({ id: nextId() }),
    ]);
    expect(rows[0].r.status).toBe("refunded");
    expect(await linesFor(rows[0].r.txn_id)).toEqual([
      { account: "SHOP-REV", debit: 640, credit: 0 },
      { account: "SHOP-DLV", debit: 60, credit: 0 },
      { account: "W-01711000001", debit: 0, credit: 700 },
    ]);
    expect(await balance("W-01711000001")).toBe(5_000);
    expect(await balance("MFS-CLR")).toBe(mfsBefore);
    expect(await stockOf(tea)).toBe(stockBefore + 2);
    const t = await pg.query("select method, fee from public.transactions where id = $1", [rows[0].r.txn_id]);
    expect(t.rows[0]).toEqual({ method: "hatpay", fee: 0 });
  });
});

describe("Bazar orders paid from the wallet", () => {
  it("the total waits in ESCROW; the buyer's 'I received it' pays the seller, like MFS", async () => {
    await cashIn("01711000002", 20_000);
    await addToBag("01711000002", saree, 1);
    const o = await place("01711000002", "market", "hatpay");
    expect(o.total).toBe(4_860);
    const r = await pay(o.id, "01711000002");
    expect(await linesFor(r.txn_id)).toEqual([
      { account: "W-01711000002", debit: 4_860, credit: 0 },
      { account: "ESCROW", debit: 0, credit: 4_860 },
    ]);
    const adv = (to: string, user: string, role: string) =>
      pg.query("select public.advance_order($1, $2, $3, $4, $5::jsonb)", [o.id, to, ids[user], role, JSON.stringify({ id: nextId() })]);
    await adv("packed", SELLER, "seller");
    await adv("out_for_delivery", SELLER, "seller");
    await adv("delivered", "01711000002", "buyer");
    expect(await balance("ESCROW")).toBe(0);
    expect(await balance(`S-${SELLER}`)).toBe(4_800 - 240);
    const rel = await pg.query("select txn_type, method from public.transactions where order_id = $1 and txn_type = 'escrow_release'", [o.id]);
    expect(rel.rows).toEqual([{ txn_type: "escrow_release", method: "hatpay" }]);
  });

  it("refund before delivery: from ESCROW back to the wallet", async () => {
    await addToBag("01711000002", saree, 1);
    const o = await place("01711000002", "market", "hatpay");
    await pay(o.id, "01711000002");
    const before = await balance("W-01711000002");
    const { rows } = await pg.query<{ r: { txn_id: string } }>("select public.refund_order($1, $2, 'seller cannot send it', $3::jsonb) as r", [
      o.id,
      ids[ADMIN],
      JSON.stringify({ id: nextId() }),
    ]);
    expect(await linesFor(rows[0].r.txn_id)).toEqual([
      { account: "ESCROW", debit: 4_860, credit: 0 },
      { account: "W-01711000002", debit: 0, credit: 4_860 },
    ]);
    expect(await balance("W-01711000002")).toBe(before + 4_860);
  });

  it("an unpaid HatPay order can still be cancelled by the buyer; stock goes back", async () => {
    await addToBag("01711000002", saree, 2);
    const before = await stockOf(saree);
    const o = await place("01711000002", "market", "hatpay");
    expect(await stockOf(saree)).toBe(before - 2);
    await pg.query("select public.cancel_order($1, $2, 'buyer', null)", [o.id, ids["01711000002"]]);
    expect((await orderOf(o.id)).status).toBe("cancelled");
    expect(await stockOf(saree)).toBe(before);
  });
});

describe("checkout_velocity counts Test MFS payments and HatPay checkouts together", () => {
  /** n failed HatPay attempts (empty wallet) on one waiting order. */
  async function failedAttempts(user: string, times: number) {
    await addToBag(user, tea, 1);
    const o = await place(user, "shop", "hatpay");
    for (let i = 0; i < times; i++) expect((await pay(o.id, user)).status).toBe("failed");
    return o;
  }

  it("the 6th attempt in 10 minutes is held with its entries stored; the wallet is untouched", async () => {
    const o = await failedAttempts("01711000003", 5);
    await cashIn("01711000003", 2_000);
    const r = await pay(o.id, "01711000003");
    expect(r).toMatchObject({ status: "held", rule: "checkout_velocity", order_status: "held" });
    expect(await balance("W-01711000003")).toBe(2_000);
    const t = await pg.query<{ pending: unknown[] }>("select pending from public.transactions where id = $1", [r.txn_id]);
    expect(t.rows[0].pending).toEqual([
      { account: "W-01711000003", debit: 380, credit: 0 },
      { account: "SHOP-REV", debit: 0, credit: 320 },
      { account: "SHOP-DLV", debit: 0, credit: 60 },
    ]);
    expect(await auditFor(r.txn_id)).toEqual([
      { action: "checkout_attempt", rule: null },
      { action: "hold_placed", rule: "checkout_velocity" },
    ]);

    // The ops desk releases it: the stored entries post and the order is paid.
    await pg.query("select public.release_hold($1, $2)", [r.txn_id, ADMIN]);
    expect(await balance("W-01711000003")).toBe(1_620);
    expect(await orderOf(o.id)).toEqual({ status: "paid", txn_id: r.txn_id });
  });

  it("rejected: nothing moves, the order is cancelled and its stock goes back", async () => {
    const o = await failedAttempts("01711000004", 5);
    await cashIn("01711000004", 2_000);
    const stock = await stockOf(tea);
    const r = await pay(o.id, "01711000004");
    expect(r.status).toBe("held");
    await pg.query("select public.reject_hold($1, $2, 'not the owner')", [r.txn_id, ADMIN]);
    expect(await balance("W-01711000004")).toBe(2_000);
    expect((await orderOf(o.id)).status).toBe("cancelled");
    expect(await stockOf(tea)).toBe(stock + 1);
  });

  it("an MFS capture after 5 HatPay attempts is held too", async () => {
    await failedAttempts("01711000005", 5);
    await addToBag("01711000005", tea, 1);
    const mfs = await place("01711000005", "shop", "mfs");
    await pg.query("insert into public.payments (id, order_id, payer_id, amount, merchant, status, approved_amount) values ('PAYHTPAY', $1, $2, $3, 'SHOP', 'authorized', $3)", [
      mfs.id,
      ids["01711000005"],
      mfs.total,
    ]);
    const { rows } = await pg.query<{ r: Paid }>("select public.capture_payment($1, $2, 'PAYHTPAY', $3::jsonb, $4::jsonb) as r", [
      mfs.id,
      ids["01711000005"],
      JSON.stringify({ id: nextId(), channel: "web" }),
      JSON.stringify(SHOP_RULES_DB),
    ]);
    expect(rows[0].r).toMatchObject({ status: "held", rule: "checkout_velocity" });
  });

  it("4 earlier attempts are under the limit: the 5th goes through", async () => {
    const o = await failedAttempts("01711000006", 4);
    await cashIn("01711000006", 2_000);
    expect((await pay(o.id, "01711000006")).status).toBe("success");
  });
});

describe("integrity", () => {
  it("orders and transactions accept only mfs, cod or hatpay", async () => {
    await expect(pg.query("update public.orders set method = 'card' where id = 50001")).rejects.toThrow(/orders_method_check/);
    await expect(
      pg.query(
        "insert into public.transactions (id, product_line, txn_type, amount, channel, city, method, status) values ('ZZZZZZZZ', 'shop', 'checkout', 1, 'web', 'Dhaka', 'card', 'failed')",
      ),
    ).rejects.toThrow(/transactions_method_check/);
  });

  it("reconciliation passes with HatPay orders paid, refunded, held, released and delivered", async () => {
    const { rows } = await pg.query<{ r: { all_ok: boolean; checks: { check: string; ok: boolean; problems: unknown[] }[] } }>("select public.reconciliation() as r");
    const failing = rows[0].r.checks.filter((c) => !c.ok);
    expect(failing).toEqual([]);
    expect(rows[0].r.all_ok).toBe(true);
  });

  it("reconciliation spots a paid HatPay order whose checkout did not come from the buyer's wallet", async () => {
    // Tamper with a paid order inside a rolled-back transaction: give it to another buyer, so its
    // checkout's wallet debit (W-01711000002) is no longer the buyer's own wallet.
    const other = (await pg.query<{ id: string }>("select id from public.transactions where txn_type = 'checkout' and method = 'hatpay' and status = 'success' and from_user = $1 limit 1", [ids["01711000002"]])).rows[0].id;
    await pg.query("begin");
    try {
      await pg.query("update public.transactions set from_user = $1 where id = $2", [ids["01711000006"], other]);
      await pg.query("update public.orders set buyer_id = $1 where id = (select order_id from public.transactions where id = $2)", [ids["01711000006"], other]);
      const { rows } = await pg.query<{ r: { checks: { check: string; ok: boolean; problems: { problem: string }[] }[] } }>("select public.reconciliation() as r");
      const pm = rows[0].r.checks.find((c) => c.check === "payments_match")!;
      expect(pm.ok).toBe(false);
      expect(pm.problems.map((p) => p.problem)).toContain("the checkout did not take the total from the buyer's HatPay wallet");
    } finally {
      await pg.query("rollback");
    }
  });

  it("pay_order_hatpay and shop_payment_attempts are not callable by anon or authenticated", async () => {
    const { rows } = await pg.query(
      "select grantee from information_schema.routine_privileges where routine_name in ('pay_order_hatpay', 'shop_payment_attempts') and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    expect(rows).toEqual([]);
  });
});

describe("pricing and bodies", () => {
  it("a HatPay order costs goods + delivery, no COD charge", () => {
    expect(priceOrder("shop", "hatpay", "Sylhet", 1_000)).toEqual({ subtotal: 1_000, delivery: 120, cod_fee: 0, total: 1_120, commission: 0 });
  });

  it("bodies", () => {
    expect(placeOrderBody.safeParse({ store: "shop", method: "hatpay", address: "House 1, Road 2, Mirpur" }).success).toBe(true);
    expect(placeOrderBody.safeParse({ store: "shop", method: "card", address: "House 1, Road 2, Mirpur" }).success).toBe(false);
    expect(hatpayPayBody.safeParse({ pin: "1234" }).success).toBe(true);
    expect(hatpayPayBody.safeParse({ pin: "12" }).success).toBe(false);
    expect(hatpayPayBody.safeParse({}).success).toBe(false);
  });
});
