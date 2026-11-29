import "server-only";
import { db } from "./db";
import { writeAudit } from "./record";

/**
 * Appends one line to the audit log: who, what, when, which rule.
 * Never pass a PIN, a one-time code, an NID or a card number in `detail`.
 */
export async function audit(
  actor: string,
  action: string,
  extra: { txnId?: string; orderId?: number; rule?: string; detail?: string } = {},
): Promise<void> {
  await writeAudit(db(), actor, action, extra);
}
