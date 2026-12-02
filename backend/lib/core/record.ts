// Recording transactions and audit lines. Takes the Supabase client as a parameter (no "server-only"),
// so the API and the seed scripts share exactly the same code.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newTxnId } from "./ids";
import type { Entry } from "./ledger-rules";

export type TxnInput = {
  product_line: "wallet" | "merchant" | "shop" | "market";
  txn_type: string;
  from_user?: string | null;
  to_user?: string | null;
  amount: number;
  fee?: number;
  delivery?: number;
  channel: "app" | "web" | "agent" | "qr";
  city: string;
  method?: "mfs" | "cod" | "hatpay";
  status: "success" | "failed" | "held";
  rule_name?: string | null;
  reason?: string | null;
  order_id?: number | null;
  merchant_code?: string | null;
  provider_ref?: string | null;
  device?: string | null;
  /**
   * SEED SCRIPTS ONLY: the time to record (and to measure the fraud rules from).
   * API code must never set this; it would let a client backdate a payment.
   */
  created_at?: string;
};

export type AuditLine = { actor: string; action: string; rule?: string | null; detail?: string | null };

/**
 * Records one transaction atomically through record_transaction(): the row, its ledger entries
 * (posted if success, stored if held) and its audit lines. Returns the new transaction id.
 * Database errors are thrown as Error with the database message (e.g. "insufficient:W-…").
 */
export async function recordTransaction(
  client: SupabaseClient,
  txn: TxnInput,
  entries: Entry[] | null,
  audit: AuditLine[],
): Promise<string> {
  const lines = entries ? entries.filter((e) => e.debit + e.credit > 0) : null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newTxnId();
    const { error } = await client.rpc("record_transaction", {
      p_txn: { ...txn, id },
      p_entries: lines,
      p_audit: audit,
    });
    if (!error) return id;
    // 23505 = the id is already taken: try another one.
    if (error.code === "23505" && error.message.includes("transactions_pkey")) continue;
    throw new Error(error.message);
  }
  throw new Error("Could not find a free transaction id after 3 tries.");
}

/** One audit line not tied to a transaction (sign-in, account creation, …). */
export async function writeAudit(
  client: SupabaseClient,
  actor: string,
  action: string,
  extra: { txnId?: string; orderId?: number; rule?: string; detail?: string } = {},
): Promise<void> {
  const { error } = await client.from("audit_log").insert({
    actor,
    action,
    txn_id: extra.txnId ?? null,
    order_id: extra.orderId ?? null,
    rule: extra.rule ?? null,
    detail: extra.detail ?? null,
  });
  if (error) throw new Error(`audit log write failed: ${error.message}`);
}
