import type { NextRequest } from "next/server";
import { ApiError, handle, ok } from "@/backend/lib/core/http";
import { paymentId } from "@/backend/lib/core/schemas";
import { requireSession } from "@/backend/lib/core/session";
import { mockPayPage } from "@/backend/lib/shop/orders";

// GET /api/mock-mfs/payments/:id — Test MFS (mock provider): what the payment page shows. The payer only.
export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/mock-mfs/payments/[id]">) => {
  const me = await requireSession();
  const id = paymentId.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "payment_not_found", "No such payment.");
  return ok(await mockPayPage(me, id.data));
});
