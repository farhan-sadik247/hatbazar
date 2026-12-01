import { db } from "@/backend/lib/core/db";
import { handle, ok } from "@/backend/lib/core/http";
import { requireRole } from "@/backend/lib/core/session";
import { settleAllShops } from "@/backend/lib/merchant/settlement";

// POST /api/v1/ops/settle-all — settle every shop with unsettled takings, in full. Ops desk only.
export const POST = handle(async () => {
  const me = await requireRole("admin");
  return ok(await settleAllShops(db(), me.walletId));
});
