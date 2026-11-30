// Settling a shop's takings through settle_merchant() (g2_settlement.sql). Takes the Supabase
// client as a parameter (no "server-only"), so the API and the seed scripts share it.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newTxnId } from "../core/ids";
import { MERCHANT_FEES } from "./fees";

export type SettleResult =
  | { status: "success"; txn_id: string; amount: number; fee: number; net: number }
  | { status: "nothing" };

export class SettleChanged extends Error {
  constructor(public unsettled: number) {
    super(`settle_changed:${unsettled}`);
  }
}

/**
 * Settles one shop. `amount` = the amount the merchant saw (null = everything unsettled).
 * `createdAt` is for SEED SCRIPTS ONLY. Throws SettleChanged if less is unsettled than `amount`.
 */
export async function settleMerchant(
  client: SupabaseClient,
  walletId: string,
  opts: { amount: number | null; actor: string; channel: "app" | "web"; createdAt?: string },
): Promise<SettleResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await client.rpc("settle_merchant", {
      p_wallet_id: walletId,
      p_amount: opts.amount,
      p_fee_pct: MERCHANT_FEES.settlement.value,
      p_txn: { id: newTxnId(), channel: opts.channel, ...(opts.createdAt ? { created_at: opts.createdAt } : {}) },
      p_actor: opts.actor,
    });
    if (!error) return data as SettleResult;
    if (error.code === "23505" && error.message.includes("transactions_pkey")) continue; // id taken
    const changed = /settle_changed:(\d+)/.exec(error.message);
    if (changed) throw new SettleChanged(Number(changed[1]));
    throw new Error(error.message);
  }
  throw new Error("Could not find a free transaction id after 3 tries.");
}

/** Every shop with unsettled takings, settled in full, one after another. */
export async function settleAllShops(client: SupabaseClient, actor: string, createdAt?: string) {
  const { data: shops, error } = await client
    .from("balances")
    .select("code, balance")
    .eq("kind", "merchant_unsettled")
    .gt("balance", 0)
    .order("code");
  if (error) throw new Error(error.message);
  const settled: { merchant_code: string; txn_id: string; amount: number; fee: number; net: number }[] = [];
  for (const s of shops) {
    const wallet = s.code.slice(3); // "MU-01911000001" → "01911000001"
    const r = await settleMerchant(client, wallet, { amount: null, actor, channel: "web", createdAt });
    if (r.status === "success") settled.push({ merchant_code: `M-${wallet}`, txn_id: r.txn_id, amount: r.amount, fee: r.fee, net: r.net });
  }
  return {
    shops: settled.length,
    total: settled.reduce((s, x) => s + x.amount, 0),
    fees: settled.reduce((s, x) => s + x.fee, 0),
    settled,
  };
}
