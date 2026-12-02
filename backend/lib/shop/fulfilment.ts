// Moving orders, cancel and refund for the API (Groups 3 + 4, part 3). Server only.
// The rules (who may make which move, when money posts) live in the database functions
// advance_order(), cancel_order() and refund_order() (g3_order_states.sql); this file
// picks the caller's role and turns refusals into sentences.
import "server-only";
import { db } from "../core/db";
import { ApiError } from "../core/errors";
import { advanceOrderDb, cancelOrderDb, refundOrderDb, type MoveRole, type MoveTo, type OrderRow } from "./checkout";
import type { PayMethod, ShopStore } from "./fees";
import { orderDetail, publicOrder } from "./orders";

type Me = { userId: string; walletId: string; role: string };

const STEP_NAMES: Record<string, string> = {
  pending_payment: "waiting for payment",
  paid: "paid",
  placed: "placed (cash on delivery)",
  held: "held for review",
  packed: "packed",
  out_for_delivery: "out for delivery",
  delivered: "delivered",
  refunded: "refunded",
  cancelled: "cancelled",
};
export const said = (s: string) => STEP_NAMES[s] ?? s.replace(/_/g, " ");

/** Turns a refusal from the database into a status code and a sentence. */
export function orderError(m: string, orderId: number): never {
  if (m.includes("order_not_found")) throw new ApiError(404, "order_not_found", `No order ${orderId} for this account.`);
  const move = /bad_move:(\w+):(\w+)/.exec(m);
  if (move) {
    throw new ApiError(
      409,
      "bad_move",
      move[2] === "none"
        ? `Order ${orderId} is ${said(move[1])}; it cannot move on.`
        : `Order ${orderId} is ${said(move[1])}; the next step is ${said(move[2])}.`,
    );
  }
  if (m.includes("not_allowed:seller_delivered")) {
    throw new ApiError(403, "forbidden", "A seller cannot mark an order delivered. The buyer confirms it (or the ops desk).");
  }
  if (m.includes("not_allowed:buyer")) {
    throw new ApiError(409, "not_bazar", `Order ${orderId} is a Hatbazar Store order: the ops desk marks it delivered.`);
  }
  if (m.includes("not_allowed")) throw new ApiError(403, "forbidden", "You cannot make this change to the order.");
  const cancel = /cannot_cancel:(\w+):(\w+)/.exec(m);
  if (cancel) {
    const [, status, method] = cancel;
    const paid = method !== "cod" && !["pending_payment", "refunded", "cancelled"].includes(status); // MFS or HatPay
    const codMoving = method === "cod" && ["packed", "out_for_delivery"].includes(status);
    throw new ApiError(
      409,
      "cannot_cancel",
      paid
        ? status === "paid"
          ? `Order ${orderId} is already paid: the ops desk refunds it instead.`
          : `Order ${orderId} is ${said(status)} and already paid: the ops desk refunds it instead.`
        : codMoving
          ? `Order ${orderId} is ${said(status)}; ask the ops desk to cancel it.`
          : `Order ${orderId} is ${said(status)}; it cannot be cancelled.`,
    );
  }
  const refund = /cannot_refund:(\w+):(\w+)/.exec(m);
  if (refund) {
    const [, status, method] = refund;
    throw new ApiError(
      409,
      "cannot_refund",
      method === "cod" && !["refunded", "cancelled"].includes(status)
        ? `Order ${orderId} is cash on delivery and ${said(status)}: no money has moved yet, so cancel it instead.`
        : `Order ${orderId} is ${said(status)}; there is nothing to refund.`,
    );
  }
  if (m.startsWith("insufficient:")) {
    throw new ApiError(409, "insufficient_balance", "The seller's balance is too low for this refund. Nothing was changed.");
  }
  throw new Error(m);
}

async function run<T>(orderId: number, me: Me, step: () => Promise<T>) {
  let r: T;
  try {
    r = await step();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    orderError(err instanceof Error ? err.message : String(err), orderId);
  }
  return { ...r, order: await orderDetail(me, orderId) };
}

/** POST /api/v1/orders/:id/advance — the ops desk (any order) or a Bazar seller (own order, up to out for delivery). */
export function advanceOrder(me: Me, orderId: number, to: MoveTo) {
  const role: MoveRole = me.role === "admin" ? "admin" : "seller";
  return run(orderId, me, () => advanceOrderDb(db(), { orderId, to, userId: me.userId, role }));
}

/** POST /api/v1/orders/:id/received — the buyer confirms a Bazar delivery: escrow goes to the seller. */
export function confirmReceived(me: Me, orderId: number) {
  return run(orderId, me, () => advanceOrderDb(db(), { orderId, to: "delivered", userId: me.userId, role: "buyer" }));
}

/** POST /api/v1/orders/:id/cancel — the buyer (waiting for payment, or COD placed) or the ops desk (no money moved yet). */
export function cancelOrder(me: Me, orderId: number, reason?: string) {
  const role = me.role === "admin" ? "admin" : "buyer";
  return run(orderId, me, () => cancelOrderDb(db(), { orderId, userId: me.userId, role, reason }));
}

/** POST /api/v1/orders/:id/refund — ops desk only. */
export function refundOrder(me: Me, orderId: number, reason: string) {
  return run(orderId, me, () => refundOrderDb(db(), { orderId, adminId: me.userId, reason }));
}

type OpsOrderRow = OrderRow & {
  buyer: { wallet_id: string; name: string } | null;
  seller: { wallet_id: string; name: string } | null;
};

/** GET /api/v1/ops/orders — every order (newest first), for the ops desk. */
export async function opsOrders(f: { store?: ShopStore; status?: string; method?: PayMethod; limit: number; offset: number }) {
  let q = db()
    .from("orders")
    .select("*, buyer:users!orders_buyer_id_fkey(wallet_id, name), seller:users!orders_seller_id_fkey(wallet_id, name)", { count: "exact" });
  if (f.store) q = q.eq("store", f.store);
  if (f.status) q = q.eq("status", f.status);
  if (f.method) q = q.eq("method", f.method);
  const { data, error, count } = await q
    .order("created_at", { ascending: false })
    .range(f.offset, f.offset + f.limit - 1)
    .returns<OpsOrderRow[]>();
  if (error) throw new Error(error.message);
  return {
    total: count ?? 0,
    limit: f.limit,
    offset: f.offset,
    rows: data.map((o) => ({
      ...publicOrder(o),
      buyer: o.buyer,
      seller: o.seller ? { seller_code: `S-${o.seller.wallet_id}`, name: o.seller.name } : null,
      commission: o.commission,
      updated_at: o.updated_at,
    })),
  };
}
