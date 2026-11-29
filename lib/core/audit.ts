import "server-only";
import { db } from "./db";

/**
 * Appends one line to the audit log: who, what, when, which rule.
 * Never pass a PIN, a one-time code, an NID or a card number in `detail`.
 */
export async function audit(
  actor: string,
  action: string,
  extra: { txnId?: string; orderId?: number; rule?: string; detail?: string } = {},
): Promise<void> {
  const { error } = await db().from("audit_log").insert({
    actor,
    action,
    txn_id: extra.txnId ?? null,
    order_id: extra.orderId ?? null,
    rule: extra.rule ?? null,
    detail: extra.detail ?? null,
  });
  if (error) throw new Error(`audit log write failed: ${error.message}`);
}
