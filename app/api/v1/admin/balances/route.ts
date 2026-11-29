import { listBalances } from "@/lib/core/admin";
import { handle, ok } from "@/lib/core/http";
import { requireRole } from "@/lib/core/session";

// GET /api/v1/admin/balances — every ledger account and the trial balance. Ops desk only.
export const GET = handle(async () => {
  await requireRole("admin");
  return ok(await listBalances());
});
