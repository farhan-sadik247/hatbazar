// "Hatbazar Pay": the mock MFS payment service for shop checkouts (test money only).
// It behaves like an outside provider with its own `payments` table: the shop server creates a
// payment for the order total; the buyer approves or declines it on the provider (here: a POST,
// driven from Postman); the shop server then looks the payment up itself before the order is paid.
// Takes the Supabase client as a parameter so the API and the seed scripts share it.
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Test credentials for the payment page (fictional). */
export const HATPAY_TEST = { msisdn: "01700000000", pin: "1111" };

/** How much less the `short` test switch approves, to show amount_mismatch. */
export const SHORT_BY = 100;

export type PayMode = "normal" | "short" | "decline";

export function newPaymentId(): string {
  let id = "PAY";
  for (let i = 0; i < 5; i++) id += ALPHABET[randomInt(ALPHABET.length)];
  return id;
}

/** What the provider approves for each test switch. Pure, unit-tested. */
export function decide(amount: number, mode: PayMode): { status: "authorized" | "declined"; approved_amount: number | null; reason: string | null } {
  if (mode === "decline") return { status: "declined", approved_amount: null, reason: "Declined by the test switch" };
  if (mode === "short") return { status: "authorized", approved_amount: Math.max(amount - SHORT_BY, 1), reason: `Approved Tk ${SHORT_BY} less (test switch)` };
  return { status: "authorized", approved_amount: amount, reason: null };
}

export type PaymentRow = {
  id: string;
  order_id: number;
  payer_id: string;
  amount: number;
  merchant: "SHOP" | "ESCROW";
  status: "created" | "authorized" | "declined";
  approved_amount: number | null;
  mode: PayMode | null;
  reason: string | null;
  created_at: string;
  decided_at: string | null;
  captured_at: string | null;
};

/** The shop server asks the provider for a payment of the order total. */
export async function createPayment(
  client: SupabaseClient,
  order: { id: number; buyer_id: string; total: number; store: "shop" | "market" },
  at?: string,
): Promise<PaymentRow> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await client
      .from("payments")
      .insert({
        id: newPaymentId(),
        order_id: order.id,
        payer_id: order.buyer_id,
        amount: order.total,
        merchant: order.store === "shop" ? "SHOP" : "ESCROW",
        ...(at ? { created_at: at } : {}),
      })
      .select()
      .single<PaymentRow>();
    if (!error) return data;
    if (error.code === "23505") continue; // id taken
    throw new Error(error.message);
  }
  throw new Error("Could not find a free payment id after 3 tries.");
}

/**
 * The buyer approves (or declines) on the provider. Only a payment still `created` changes,
 * in one conditional update, so it is decided once. Returns null if nothing matched.
 */
export async function decidePayment(client: SupabaseClient, id: string, payerId: string, mode: PayMode, at?: string) {
  const { data: p, error: perr } = await client
    .from("payments")
    .select("amount")
    .eq("id", id)
    .eq("payer_id", payerId)
    .maybeSingle<{ amount: number }>();
  if (perr) throw new Error(perr.message);
  if (!p) return null;
  const d = decide(p.amount, mode);
  const { data, error } = await client
    .from("payments")
    .update({ ...d, mode, decided_at: at ?? new Date().toISOString() })
    .eq("id", id)
    .eq("payer_id", payerId)
    .eq("status", "created")
    .select()
    .maybeSingle<PaymentRow>();
  if (error) throw new Error(error.message);
  return data;
}
