import { handle, ok } from "@/lib/core/http";
import { requireRole } from "@/lib/core/session";
import { merchantToday } from "@/lib/merchant/desk";

// GET /api/v1/merchant/today — the shop's payments and takings today, balances, latest payments. Merchant only.
export const GET = handle(async () => {
  const me = await requireRole("merchant");
  return ok(await merchantToday(me));
});
