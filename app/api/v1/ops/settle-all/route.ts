import { db } from "@/lib/core/db";
import { handle, ok } from "@/lib/core/http";
import { requireRole } from "@/lib/core/session";
import { settleAllShops } from "@/lib/merchant/settlement";

// POST /api/v1/ops/settle-all — settle every shop with unsettled takings, in full. Ops desk only.
export const POST = handle(async () => {
  const me = await requireRole("admin");
  return ok(await settleAllShops(db(), me.walletId));
});
