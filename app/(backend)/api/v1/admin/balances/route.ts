import { listBalances } from "@/backend/lib/core/admin";
import { handle, ok } from "@/backend/lib/core/http";
import { requireRole } from "@/backend/lib/core/session";

// GET /api/v1/admin/balances — every ledger account and the trial balance. Ops desk only.
export const GET = handle(async () => {
  await requireRole("admin");
  return ok(await listBalances());
});
