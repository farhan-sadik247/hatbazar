import { handle, ok } from "@/backend/lib/core/http";
import { requireRole } from "@/backend/lib/core/session";
import { merchantToday } from "@/backend/lib/merchant/desk";

// GET /api/v1/merchant/today — the shop's payments and takings today, balances, latest payments. Merchant only.
export const GET = handle(async () => {
  const me = await requireRole("merchant");
  return ok(await merchantToday(me));
});
