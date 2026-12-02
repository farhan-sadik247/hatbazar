// Checkout and orders for the API (Groups 3 + 4, part 2). Server only.
//   preview  → the price from the database, before anything is created
//   place    → place_order(): order created, stock reserved, bag emptied;
//              MFS: a Test MFS payment is created for the total
//   capture  → capture_payment(): the server checks the payment itself; only then is the order paid
//   hatpay   → the buyer's HatPay PIN, then pay_order_hatpay(): the total comes straight from the
//              buyer's own wallet (no Test MFS); only then is the order paid
import "server-only";
import { checkPin } from "../core/auth";
import { db } from "../core/db";
import { ApiError } from "../core/errors";
import { viewBags } from "./bag";
import { STORE_NAMES } from "./catalogue";
import { capturePaymentDb, payOrderHatpayDb, placeOrderDb, type OrderRow } from "./checkout";
import { priceOrder, type PayMethod, type ShopStore } from "./fees";
import { createPayment, decidePayment, MOCK_PAY_TEST, type PaymentRow, type PayMode } from "./mock-pay";

type Me = { userId: string; walletId: string; role: string };

async function myCity(me: Me): Promise<string> {
  const { data, error } = await db().from("users").select("city").eq("id", me.userId).single();
  if (error) throw new Error(error.message);
  return data.city;
}

/** The buyer's HatPay wallet balance, read from the ledger. */
async function walletBalance(me: Me): Promise<{ account: string; balance: number }> {
  const account = `W-${me.walletId}`;
  const { data, error } = await db().from("balances").select("balance").eq("code", account).maybeSingle();
  if (error) throw new Error(error.message);
  return { account, balance: Number(data?.balance ?? 0) };
}

/** What paying `total` from the wallet does to it. Server-side numbers only (the screen just shows them). */
function walletAfter(w: { account: string; balance: number }, total: number) {
  return { pay_from: w.account, balance: w.balance, balance_after: w.balance - total, enough_balance: w.balance - total >= 0 };
}

const PAYEE: Record<ShopStore, string> = { shop: "Hatbazar Store", market: "Hatbazar Bazar (escrow)" };

/** How to pay a hatpay order: the confirm screen, then the PIN. */
function hatpayInstructions(o: OrderRow, w: { account: string; balance: number }) {
  return {
    order_id: o.id,
    store: o.store,
    pay_to: PAYEE[o.store],
    amount: o.total,
    fee: 0,
    ...walletAfter(w, o.total),
    confirm_on: `/api/v1/orders/${o.id}/hatpay`,
    then_pay: { method: "POST", path: `/api/v1/orders/${o.id}/hatpay`, body: { pin: "your HatPay PIN" } },
  };
}

/** How to pay a payment on Test MFS (the mock provider), for Postman and the docs. */
function payInstructions(p: PaymentRow) {
  return {
    payment_id: p.id,
    amount: p.amount,
    status: p.status,
    pay_on: `/api/mock-mfs/payments/${p.id}`,
    then_pay: { method: "POST", path: `/api/mock-mfs/payments/${p.id}/pay`, body: { msisdn: MOCK_PAY_TEST.msisdn, pin: MOCK_PAY_TEST.pin, mode: "normal | short | decline" } },
    then_capture: { method: "POST", path: `/api/v1/orders/${p.order_id}/capture`, body: { payment_id: p.id } },
  };
}

/** GET /api/v1/checkout: the bag priced by the server, with delivery and (COD) the handling charge. */
export async function checkoutPreview(me: Me, store: ShopStore, method: PayMethod, city?: string) {
  const deliverTo = city ?? (await myCity(me));
  const bag = (await viewBags(me, store))[store]!;
  const price = priceOrder(store, method, deliverTo, bag.subtotal);
  const problems = bag.lines.filter((l) => l.problem).map((l) => `${l.name}: ${l.problem}`);
  if (!bag.lines.length) problems.push(`Your ${STORE_NAMES[store]} bag is empty.`);
  const wallet = method === "hatpay" ? walletAfter(await walletBalance(me), price.total) : null;
  if (wallet && !wallet.enough_balance && bag.lines.length) {
    problems.push(`Not enough in your HatPay wallet: balance Tk ${wallet.balance}, total Tk ${price.total}. Add money or choose another way to pay.`);
  }
  return {
    store,
    store_name: STORE_NAMES[store],
    seller: bag.seller,
    method,
    city: deliverTo,
    lines: bag.lines,
    subtotal: price.subtotal,
    delivery: price.delivery,
    cod_fee: price.cod_fee,
    total: price.total,
    wallet, // hatpay only: balance before and after, from the ledger
    can_place: problems.length === 0,
    problems,
  };
}

function placeError(message: string, store: ShopStore): never {
  if (message.includes("bag_empty")) throw new ApiError(422, "bag_empty", `Your ${STORE_NAMES[store]} bag is empty.`);
  const gone = /not_on_sale:(.+)$/.exec(message);
  if (gone) throw new ApiError(422, "not_on_sale", `${gone[1].trim()} is no longer on sale. Remove it from your bag.`);
  const stock = /stock:(.+):(\d+)$/.exec(message);
  if (stock) {
    const n = Number(stock[2]);
    throw new ApiError(422, "not_enough_stock", n === 0 ? `${stock[1]} is sold out. Remove it from your bag.` : `Only ${n} of ${stock[1]} left. Lower the quantity.`);
  }
  if (message.includes("two_sellers")) throw new ApiError(409, "bag_other_seller", "Your Bazar bag holds items from two sellers. Keep one seller's items.");
  throw new Error(message);
}

/** POST /api/v1/orders: places the order from the bag. MFS orders also get a Test MFS payment;
 *  HatPay orders get the confirm details (pay with the PIN at POST /api/v1/orders/:id/hatpay). */
export async function placeOrder(
  me: Me,
  body: { store: ShopStore; method: PayMethod; city?: string; address: string },
  channel: "app" | "web",
) {
  const city = body.city ?? (await myCity(me));
  if (body.method === "hatpay") {
    // Do not reserve stock for an order the wallet cannot pay. pay_order_hatpay() checks the
    // balance again, under the wallet lock, when the buyer confirms.
    const bag = (await viewBags(me, body.store))[body.store]!;
    const { total } = priceOrder(body.store, "hatpay", city, bag.subtotal);
    const w = await walletBalance(me);
    if (bag.lines.length && w.balance < total) {
      throw new ApiError(422, "insufficient_balance", `Not enough in your HatPay wallet: balance Tk ${w.balance}, total Tk ${total}. Nothing was ordered.`);
    }
  }
  let order: OrderRow;
  try {
    order = await placeOrderDb(db(), { buyerId: me.userId, store: body.store, method: body.method, city, address: body.address, channel });
  } catch (err) {
    placeError(err instanceof Error ? err.message : String(err), body.store);
  }
  const payment = order.method === "mfs" ? await createPayment(db(), order) : null;
  const hatpay = order.method === "hatpay" ? hatpayInstructions(order, await walletBalance(me)) : null;
  return {
    order: publicOrder(order),
    payment: payment ? payInstructions(payment) : null,
    hatpay,
    next:
      order.method === "mfs"
        ? "Pay on Test MFS, then capture: the order is paid only after the server checks the payment."
        : order.method === "hatpay"
          ? "Confirm with your HatPay PIN: the total is taken from your wallet only then."
          : order.status === "held"
          ? "Held for review (high_cod): a large cash-on-delivery order waits for the ops desk. Nothing is charged."
          : "Cash on delivery: pay the courier when it arrives.",
  };
}

export function publicOrder(o: OrderRow) {
  return {
    order_id: o.id,
    store: o.store,
    store_name: STORE_NAMES[o.store],
    status: o.status,
    method: o.method,
    subtotal: o.subtotal,
    delivery: o.delivery,
    cod_fee: o.cod_fee,
    total: o.total,
    city: o.city,
    address: o.address,
    txn_id: o.txn_id,
    placed_at: o.created_at,
  };
}

/** POST /api/v1/orders/:id/pay: a new Test MFS payment for an order still waiting for payment. */
export async function payAgain(me: Me, orderId: number) {
  const { data: o, error } = await db().from("orders").select("*").eq("id", orderId).eq("buyer_id", me.userId).maybeSingle<OrderRow>();
  if (error) throw new Error(error.message);
  if (!o) throw new ApiError(404, "order_not_found", `No order ${orderId} for this account.`);
  if (o.method === "hatpay" && o.status === "pending_payment") {
    throw new ApiError(409, "pay_with_hatpay", `Order ${orderId} is paid from your HatPay wallet: confirm with your PIN at POST /api/v1/orders/${orderId}/hatpay.`);
  }
  if (o.method !== "mfs" || o.status !== "pending_payment") {
    throw new ApiError(409, "order_not_payable", `Order ${orderId} is ${o.status.replace(/_/g, " ")}; there is nothing to pay.`);
  }
  return { order: publicOrder(o), payment: payInstructions(await createPayment(db(), o)) };
}

/** POST /api/v1/orders/:id/capture: the shop server checks the payment and, only if it is right, marks the order paid. */
export async function capture(me: Me, orderId: number, paymentId: string, channel: "app" | "web") {
  try {
    const r = await capturePaymentDb(db(), { orderId, buyerId: me.userId, paymentId, channel });
    return r;
  } catch (err) {
    const m = err instanceof Error ? err.message : String(err);
    if (m.includes("order_not_found")) throw new ApiError(404, "order_not_found", `No order ${orderId} for this account.`);
    if (m.includes("payment_not_found")) throw new ApiError(404, "payment_not_found", `No payment ${paymentId} for order ${orderId}.`);
    if (m.includes("payment_used")) throw new ApiError(409, "payment_used", `Payment ${paymentId} was already checked. Each payment counts once.`);
    if (m.includes("payment_not_decided")) throw new ApiError(409, "payment_not_decided", `Payment ${paymentId} has not been paid yet. Pay on Test MFS first.`);
    const state = /order_state:(\w+)/.exec(m);
    if (state) throw new ApiError(409, "order_not_payable", `Order ${orderId} is ${state[1].replace(/_/g, " ")}; it is not waiting for payment.`);
    throw err;
  }
}

// ---------- HatPay wallet (pay from the buyer's own balance) ----------

async function myHatpayOrder(me: Me, orderId: number): Promise<OrderRow> {
  const { data: o, error } = await db().from("orders").select("*").eq("id", orderId).eq("buyer_id", me.userId).maybeSingle<OrderRow>();
  if (error) throw new Error(error.message);
  if (!o) throw new ApiError(404, "order_not_found", `No order ${orderId} for this account.`);
  if (o.method !== "hatpay") {
    throw new ApiError(409, "not_hatpay", `Order ${orderId} is ${o.method === "mfs" ? "paid on Test MFS" : "cash on delivery"}, not from your HatPay wallet.`);
  }
  return o;
}

/** GET /api/v1/orders/:id/hatpay — what the confirm screen shows before the PIN: payee, total, balance before and after. */
export async function hatpayConfirm(me: Me, orderId: number) {
  const o = await myHatpayOrder(me, orderId);
  return { ...hatpayInstructions(o, await walletBalance(me)), status: o.status, payable: o.status === "pending_payment" };
}

/** POST /api/v1/orders/:id/hatpay { pin } — the buyer's PIN, then the total comes from their wallet. */
export async function hatpayPay(me: Me, orderId: number, pin: string, device: string, channel: "app" | "web") {
  const o = await myHatpayOrder(me, orderId);
  if (o.status !== "pending_payment") {
    throw new ApiError(409, "order_not_payable", `Order ${orderId} is ${o.status.replace(/_/g, " ")}; it is not waiting for payment.`);
  }
  // The PIN, under the same wrong-PIN limits as sign-in and wallet payments.
  try {
    await checkPin(me.walletId, pin, device, "payment");
  } catch (err) {
    if (err instanceof ApiError && err.code === "wrong_pin") {
      throw new ApiError(401, "wrong_pin", "That PIN is not right. Nothing was taken.", { pin: "That PIN is not right." });
    }
    throw err;
  }
  let r;
  try {
    r = await payOrderHatpayDb(db(), { orderId, buyerId: me.userId, channel, device });
  } catch (err) {
    const m = err instanceof Error ? err.message : String(err);
    if (m.includes("order_not_found")) throw new ApiError(404, "order_not_found", `No order ${orderId} for this account.`);
    if (m.includes("no_wallet")) throw new ApiError(403, "no_wallet", "Only a customer's HatPay wallet can pay for an order.");
    if (m.includes("not_hatpay")) throw new ApiError(409, "not_hatpay", `Order ${orderId} is not paid from the HatPay wallet.`);
    const state = /order_state:(\w+)/.exec(m);
    if (state) throw new ApiError(409, "order_not_payable", `Order ${orderId} is ${state[1].replace(/_/g, " ")}; it is not waiting for payment.`);
    throw err;
  }
  return { ...r, amount: o.total, balance: (await walletBalance(me)).balance };
}

// ---------- Test MFS (the mock provider's side) ----------

/** GET /api/mock-mfs/payments/:id — what the payment page shows. Only the payer. */
export async function mockPayPage(me: Me, id: string) {
  const { data: p, error } = await db().from("payments").select("*").eq("id", id).eq("payer_id", me.userId).maybeSingle<PaymentRow>();
  if (error) throw new Error(error.message);
  if (!p) throw new ApiError(404, "payment_not_found", `No payment ${id}.`);
  return {
    provider: "Test MFS",
    payment_id: p.id,
    pay_to: p.merchant === "SHOP" ? "Hatbazar Store" : "Hatbazar Bazar (escrow)",
    amount: p.amount,
    status: p.status,
    approved_amount: p.approved_amount,
    test_switch: ["normal (approve the full amount)", "short (approve Tk 100 less)", "decline"],
    test_credentials: { msisdn: MOCK_PAY_TEST.msisdn, pin: MOCK_PAY_TEST.pin },
  };
}

/** POST /api/mock-mfs/payments/:id/pay — the buyer approves on the provider with the test MFS number and PIN. */
export async function mockPaySubmit(me: Me, id: string, body: { msisdn: string; pin: string; mode: PayMode }) {
  if (body.msisdn !== MOCK_PAY_TEST.msisdn || body.pin !== MOCK_PAY_TEST.pin) {
    throw new ApiError(401, "mock_pay_wrong_pin", "Wrong MFS number or PIN on Test MFS (test credentials are in the docs).");
  }
  const p = await decidePayment(db(), id, me.userId, body.mode);
  if (!p) {
    const { data, error } = await db().from("payments").select("status").eq("id", id).eq("payer_id", me.userId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new ApiError(404, "payment_not_found", `No payment ${id}.`);
    throw new ApiError(409, "payment_already_decided", `Payment ${id} is already ${data.status}. Ask the shop for a new payment.`);
  }
  return {
    provider: "Test MFS",
    payment_id: p.id,
    status: p.status,
    amount: p.amount,
    approved_amount: p.approved_amount,
    reason: p.reason,
    // The provider sends the buyer back with only the reference; the shop server looks up the amount itself.
    return_to: { method: "POST", path: `/api/v1/orders/${p.order_id}/capture`, body: { payment_id: p.id } },
  };
}

// ---------- Reading orders ----------

/** GET /api/v1/orders — your orders, newest first. */
export async function myOrders(me: Me, store?: ShopStore, limit = 50) {
  let q = db().from("orders").select("*").eq("buyer_id", me.userId).order("created_at", { ascending: false }).limit(limit);
  if (store) q = q.eq("store", store);
  const { data, error } = await q.returns<OrderRow[]>();
  if (error) throw new Error(error.message);
  return { count: data.length, rows: data.map(publicOrder) };
}

/** GET /api/v1/orders/:id — the buyer, the order's seller or the ops desk. Items, history, payments, checkout attempts. */
export async function orderDetail(me: Me, orderId: number) {
  const { data: o, error } = await db().from("orders").select("*").eq("id", orderId).maybeSingle<OrderRow>();
  if (error) throw new Error(error.message);
  const allowed = o && (me.role === "admin" || o.buyer_id === me.userId || o.seller_id === me.userId);
  // Same answer for "does not exist" and "not yours", so order numbers cannot be probed.
  if (!o || !allowed) throw new ApiError(404, "order_not_found", `No order ${orderId} for this account.`);

  const [items, events, payments, txns] = await Promise.all([
    db().from("order_items").select("product_id, name, price, qty").eq("order_id", orderId).order("product_id"),
    db().from("order_events").select("at, status, actor, note").eq("order_id", orderId).order("id"),
    db().from("payments").select("id, amount, status, approved_amount, reason, created_at, decided_at, captured_at").eq("order_id", orderId).order("created_at"),
    db().from("transactions").select("id, txn_type, amount, status, rule_name, reason, provider_ref, created_at").eq("order_id", orderId).order("created_at"),
  ]);
  for (const r of [items, events, payments, txns]) if (r.error) throw new Error(r.error.message);
  return {
    ...publicOrder(o),
    items: items.data!.map((i) => ({ ...i, line_total: i.price * i.qty })),
    history: events.data,
    payments: payments.data,
    transactions: txns.data!.map((t) => ({
      txn_id: t.id,
      type: t.txn_type,
      amount: t.amount,
      status: t.status,
      rule: t.rule_name,
      reason: t.reason,
      provider_ref: t.provider_ref,
      at: t.created_at,
    })),
  };
}
