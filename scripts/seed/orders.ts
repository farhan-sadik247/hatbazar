// One shop order as a chain of seed events, shared by store.ts (Group 3) and bazar.ts (Group 4).
// Every step goes through the same database functions as the API (place_order, Hatbazar Pay,
// capture_payment, advance_order, cancel_order, refund_order, release_hold / reject_hold), with the
// step's past time, so the rules (amount_mismatch, checkout_velocity, high_cod) decide for real.
import { advanceOrderDb, cancelOrderDb, capturePaymentDb, placeOrderDb, refundOrderDb, type OrderRow } from "../../lib/shop/checkout";
import { createPayment, decidePayment, type PayMode } from "../../lib/shop/hatpay";
import type { SeedContext, SeedEvent } from "./index";

export type OrderPlan = {
  buyer: string;
  store: "shop" | "market";
  lines: { product: number; qty: number }[];
  method: "mfs" | "cod";
  /** When the order is placed: history day, hour, minute. */
  day: number;
  hour: number;
  minute: number;
  /** MFS only: the payment attempts in order; the last one is captured. `abandon` = never pays (the buyer cancels). */
  payments?: PayMode[] | "abandon";
  /** Extra payment attempts made before paying (to trip checkout_velocity). */
  extraAttempts?: number;
  /** What happens to a hold (high_cod or checkout_velocity). */
  hold?: "release" | "reject" | "leave";
  /** Bazar: who confirms delivery. */
  confirmBy?: "buyer" | "ops";
  /** After delivery or before it. */
  ending?: "delivered" | "refund_after_delivery" | "refund_before_delivery" | "cancel_before_packing";
  label: string;
};

const OPS = "01511000001";

export function orderEvents(ctx: SeedContext, plan: OrderPlan): SeedEvent[] {
  const { at, client, userId, count } = ctx;
  const ev: SeedEvent[] = [];
  const state: { order?: OrderRow; status?: string } = {};
  const t0 = at(plan.day, plan.hour, plan.minute);
  const plus = (mins: number) => new Date(t0.getTime() + mins * 60_000);
  const add = (when: Date, step: string, run: () => Promise<void>) =>
    ev.push({ at: when, label: `${plan.label} ${step}`, run });
  const iso = (d: Date) => d.toISOString();
  const tag = plan.store === "shop" ? "store" : "bazar";

  // 1. Bag → order (the server prices it; stock reserved; high_cod may hold it).
  add(t0, "1 place", async () => {
    const buyerId = userId(plan.buyer);
    for (const l of plan.lines) {
      const { error } = await client.rpc("bag_set", { p_user: buyerId, p_product: l.product, p_qty: l.qty, p_mode: "add" });
      if (error) throw new Error(`${plan.label} bag: ${error.message}`);
    }
    state.order = await placeOrderDb(client, {
      buyerId,
      store: plan.store,
      method: plan.method,
      city: ctx.city(plan.buyer),
      address: ctx.address(plan.buyer),
      channel: ctx.chance(0.55) ? "app" : "web",
      at: iso(t0),
    });
    state.status = state.order.status;
    count(`${tag} order ${plan.method} ${state.status}`);
  });

  // 2. MFS: pay on Hatbazar Pay and capture (declines and short payments are refused, then paid again).
  let m = 1;
  if (plan.method === "mfs" && plan.payments !== "abandon") {
    const modes = plan.payments ?? ["normal"];
    add(plus(1), "2 pay", async () => {
      const o = state.order;
      if (!o) return;
      for (let k = 0; k < (plan.extraAttempts ?? 0); k++) await createPayment(client, o, iso(plus(m++))); // attempts never paid
      for (const mode of modes) {
        const p = await createPayment(client, o, iso(plus(m++)));
        await decidePayment(client, p.id, o.buyer_id, mode, iso(plus(m)));
        const r = await capturePaymentDb(client, { orderId: o.id, buyerId: o.buyer_id, paymentId: p.id, channel: o.channel, at: iso(plus(m++)) });
        state.status = r.order_status;
        count(`${tag} capture ${r.status}${r.rule ? ` (${r.rule})` : mode === "decline" ? " (declined)" : ""}`);
        if (r.status !== "failed") break;
      }
    });
  }
  if (plan.method === "mfs" && plan.payments === "abandon") {
    add(plus(180), "2 abandoned, buyer cancels", async () => {
      if (!state.order) return;
      await cancelOrderDb(client, { orderId: state.order.id, userId: state.order.buyer_id, role: "buyer", reason: "changed my mind", at: iso(plus(180)) });
      state.status = "cancelled";
      count(`${tag} cancelled (never paid)`);
    });
    return ev;
  }

  // 3. A hold: the ops desk releases, rejects or leaves it (shared holds desk, as in the API).
  add(plus(90), "3 hold review", async () => {
    if (state.status !== "held" || !state.order || plan.hold === "leave" || !plan.hold) return;
    const { data, error } = await client.from("transactions").select("id").eq("order_id", state.order.id).eq("status", "held").single();
    if (error) throw new Error(error.message);
    const r =
      plan.hold === "release"
        ? await client.rpc("release_hold", { p_txn_id: data.id, p_actor: OPS })
        : await client.rpc("reject_hold", { p_txn_id: data.id, p_actor: OPS, p_note: "seed: ops desk could not reach the buyer" });
    if (r.error) throw new Error(r.error.message);
    state.status = plan.hold === "release" ? (plan.method === "mfs" ? "paid" : "placed") : "cancelled";
    count(`${tag} hold ${plan.hold === "release" ? "released" : "rejected"}`);
  });

  if (plan.ending === "cancel_before_packing") {
    add(plus(120), "4 buyer cancels", async () => {
      if (!state.order || state.status !== "placed") return;
      await cancelOrderDb(client, { orderId: state.order.id, userId: state.order.buyer_id, role: "buyer", reason: "ordered twice", at: iso(plus(120)) });
      state.status = "cancelled";
      count(`${tag} cancelled (COD, before packing)`);
    });
    return ev;
  }
  if (plan.ending === "refund_before_delivery") {
    add(at(plan.day + 1, 9, 15), "4 refund before delivery", async () => {
      if (!state.order || state.status !== "paid") return;
      await refundOrderDb(client, { orderId: state.order.id, adminId: userId(OPS), reason: "out of stock at the warehouse", at: iso(at(plan.day + 1, 9, 15)) });
      state.status = "refunded";
      count(`${tag} refunded before delivery`);
    });
    return ev;
  }

  // 4. Fulfilment: Store by the ops desk; Bazar packed and sent by the seller, confirmed by the buyer (or ops).
  const mover = (to: string) => (plan.store === "market" && to !== "delivered" ? "seller" : "admin");
  const moverId = async (to: string) => {
    if (plan.store === "market" && to !== "delivered") {
      const { data, error } = await client.from("users").select("wallet_id").eq("id", state.order!.seller_id!).single();
      if (error) throw new Error(error.message);
      return userId(data.wallet_id);
    }
    return userId(OPS);
  };
  const step = (when: Date, to: "packed" | "out_for_delivery" | "delivered", from: string[]) =>
    add(when, `5 ${to}`, async () => {
      if (!state.order || !from.includes(state.status ?? "")) return;
      const buyerConfirms = to === "delivered" && plan.store === "market" && (plan.confirmBy ?? "buyer") === "buyer";
      const r = await advanceOrderDb(client, {
        orderId: state.order.id,
        to,
        userId: buyerConfirms ? state.order.buyer_id : await moverId(to),
        role: buyerConfirms ? "buyer" : (mover(to) as "admin" | "seller"),
        at: iso(when),
      });
      state.status = r.status;
      if (to === "delivered") count(`${tag} delivered`);
    });
  step(at(plan.day + 1, 10, (plan.minute + 7) % 60), "packed", ["paid", "placed"]);
  step(at(plan.day + 1, 15, plan.minute % 60), "out_for_delivery", ["packed"]);
  step(at(plan.day + 2, plan.store === "market" ? 18 : 12, plan.minute % 60), "delivered", ["out_for_delivery"]);

  if (plan.ending === "refund_after_delivery") {
    add(at(plan.day + 3, 11, 30), "6 refund after delivery", async () => {
      if (!state.order || state.status !== "delivered") return;
      await refundOrderDb(client, { orderId: state.order.id, adminId: userId(OPS), reason: "item returned damaged", at: iso(at(plan.day + 3, 11, 30)) });
      state.status = "refunded";
      count(`${tag} refunded after delivery`);
    });
  }
  return ev;
}
