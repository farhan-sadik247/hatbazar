// Placing an order and capturing its payment through the database functions place_order() and
// capture_payment() (g3_checkout.sql). Takes the Supabase client as a parameter (no "server-only"),
// so the API and the seed scripts share exactly the same code.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newTxnId } from "../core/ids";
import { SHOP_FEES, type PayMethod, type ShopStore } from "./fees";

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
  status: "success" | "failed";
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
  const { data, error } = await client.rpc("place_order", {
    p_buyer: o.buyerId,
    p_store: o.store,
    p_method: o.method,
    p_city: o.city,
    p_address: o.address,
    p_channel: o.channel,
    p_fees: SHOP_FEES,
    p_at: o.at ?? null,
  });
  if (error) throw new Error(error.message);
  return data as OrderRow;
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
    });
    if (!error) return data as CaptureResult;
    if (error.code === "23505" && error.message.includes("transactions_pkey")) continue; // id taken
    throw new Error(error.message);
  }
  throw new Error("Could not find a free transaction id after 3 tries.");
}
