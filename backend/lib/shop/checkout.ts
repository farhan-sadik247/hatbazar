// Placing an order and paying for it through the database functions place_order(),
// capture_payment() (g3_checkout.sql) and pay_order_hatpay() (g3_hatpay_checkout.sql). Takes the Supabase client as a parameter (no "server-only"),
// so the API and the seed scripts share exactly the same code.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newTxnId } from "../core/ids";
import { SHOP_FEES, type PayMethod, type ShopStore } from "./fees";
import { SHOP_RULES_DB } from "./rules";

export type OrderRow = {
  id: number;
  store: ShopStore;
  buyer_id: string;
  seller_id: string | null;
  subtotal: number;
  delivery: number;
  cod_fee: number;
  commission: number;
  total: number;
  method: PayMethod;
  status: string;
  city: string;
  address: string;
  channel: "app" | "web";
  txn_id: string | null;
  created_at: string;
  updated_at: string | null;
};

export type CaptureResult = {
  status: "success" | "failed" | "held";
  txn_id: string;
  rule: string | null;
  reason: string | null;
  order_status: string;
};

/** Throws Error with the database message ('bag_empty', 'stock:<name>:<n>', …) for the caller to explain. */
export async function placeOrderDb(
  client: SupabaseClient,
  o: { buyerId: string; store: ShopStore; method: PayMethod; city: string; address: string; channel: "app" | "web"; at?: string },
): Promise<OrderRow> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await client.rpc("place_order", {
      p_buyer: o.buyerId,
      p_store: o.store,
      p_method: o.method,
      p_city: o.city,
      p_address: o.address,
      p_channel: o.channel,
      p_fees: SHOP_FEES,
      p_at: o.at ?? null,
      p_rules: SHOP_RULES_DB,
      p_txn_id: newTxnId(), // used only if high_cod holds the order
    });
    if (!error) return data as OrderRow;
    if (error.code === "23505" && error.message.includes("transactions_pkey")) continue; // id taken
    throw new Error(error.message);
  }
  throw new Error("Could not find a free transaction id after 3 tries.");
}

/** Throws Error with the database message ('payment_used', 'order_state:paid', …). */
export async function capturePaymentDb(
  client: SupabaseClient,
  c: { orderId: number; buyerId: string; paymentId: string; channel: "app" | "web"; at?: string },
): Promise<CaptureResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await client.rpc("capture_payment", {
      p_order: c.orderId,
      p_buyer: c.buyerId,
      p_payment: c.paymentId,
      p_txn: { id: newTxnId(), channel: c.channel, ...(c.at ? { created_at: c.at } : {}) },
      p_rules: SHOP_RULES_DB,
    });
    if (!error) return data as CaptureResult;
    if (error.code === "23505" && error.message.includes("transactions_pkey")) continue; // id taken
    throw new Error(error.message);
  }
  throw new Error("Could not find a free transaction id after 3 tries.");
}

/**
 * Pays a hatpay order from the buyer's own wallet (pay_order_hatpay(), g3_hatpay_checkout.sql).
 * The caller must have checked the buyer's PIN first. Throws Error with the database message
 * ('not_hatpay:mfs', 'order_state:paid', 'no_wallet', …).
 */
export async function payOrderHatpayDb(
  client: SupabaseClient,
  c: { orderId: number; buyerId: string; channel: "app" | "web"; device?: string | null; at?: string },
): Promise<CaptureResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await client.rpc("pay_order_hatpay", {
      p_order: c.orderId,
      p_buyer: c.buyerId,
      p_txn: { id: newTxnId(), channel: c.channel, device: c.device ?? null, ...(c.at ? { created_at: c.at } : {}) },
      p_rules: SHOP_RULES_DB,
    });
    if (!error) return data as CaptureResult;
    if (error.code === "23505" && error.message.includes("transactions_pkey")) continue; // id taken
    throw new Error(error.message);
  }
  throw new Error("Could not find a free transaction id after 3 tries.");
}

// ---------- Part 3: order states, cancel, refund ----------

export type MoveTo = "packed" | "out_for_delivery" | "delivered";
export type MoveRole = "admin" | "seller" | "buyer";

async function withTxnId<T>(run: (id: string) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await run(newTxnId());
    if (!error) return data as T;
    if (error.code === "23505" && error.message.includes("transactions_pkey")) continue; // id taken
    throw new Error(error.message);
  }
  throw new Error("Could not find a free transaction id after 3 tries.");
}

/** One step forward; posts the delivery money where delivery moves it. Throws Error with the database message. */
export function advanceOrderDb(
  client: SupabaseClient,
  a: { orderId: number; to: MoveTo; userId: string; role: MoveRole; at?: string },
) {
  return withTxnId<{ order_id: number; status: string; txn_id: string | null }>((id) =>
    client.rpc("advance_order", {
      p_order: a.orderId,
      p_to: a.to,
      p_user: a.userId,
      p_role: a.role,
      p_txn: { id, ...(a.at ? { created_at: a.at } : {}) },
    }),
  );
}

/** Cancel while no money has moved; stock goes back. */
export async function cancelOrderDb(
  client: SupabaseClient,
  c: { orderId: number; userId: string; role: "admin" | "buyer"; reason?: string; at?: string },
) {
  const { data, error } = await client.rpc("cancel_order", {
    p_order: c.orderId,
    p_user: c.userId,
    p_role: c.role,
    p_reason: c.reason ?? null,
    p_at: c.at ?? null,
  });
  if (error) throw new Error(error.message);
  return data as { order_id: number; status: string };
}

/** Refund once money has moved (ops desk); posts the reverse; stock goes back. */
export function refundOrderDb(client: SupabaseClient, r: { orderId: number; adminId: string; reason: string; at?: string }) {
  return withTxnId<{ order_id: number; status: string; txn_id: string; amount: number }>((id) =>
    client.rpc("refund_order", {
      p_order: r.orderId,
      p_admin: r.adminId,
      p_reason: r.reason,
      p_txn: { id, ...(r.at ? { created_at: r.at } : {}) },
    }),
  );
}
