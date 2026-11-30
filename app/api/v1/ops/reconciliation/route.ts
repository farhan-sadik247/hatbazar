import { db } from "@/lib/core/db";
import { handle, ok } from "@/lib/core/http";
import { requireRole } from "@/lib/core/session";

// GET /api/v1/ops/reconciliation — ten checks that the ledger, transactions, orders and payments agree
// (reconciliation() in core_reconciliation.sql, one snapshot, read-only). For the PDF's money-flow pages.
// Returns { checked_at, all_ok, checks: [{ check, ok, what, expected, actual, problems }] }. Ops desk only.
export const GET = handle(async () => {
  await requireRole("admin");
  const { data, error } = await db().rpc("reconciliation");
  if (error) throw new Error(error.message);
  return ok(data);
});
