import type { NextRequest } from "next/server";
import { ApiError, handle, ok } from "@/lib/core/http";
import { paymentId } from "@/lib/core/schemas";
import { requireSession } from "@/lib/core/session";
import { hatpayPage } from "@/lib/shop/orders";

// GET /api/mock-mfs/payments/:id — Hatbazar Pay (mock provider): what the payment page shows. The payer only.
export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/mock-mfs/payments/[id]">) => {
  const me = await requireSession();
  const id = paymentId.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "payment_not_found", "No such payment.");
  return ok(await hatpayPage(me, id.data));
});
