import type { NextRequest } from "next/server";
import { ApiError, handle, ok, readJson } from "@/backend/lib/core/http";
import { orderIdParam, refundBody } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { refundOrder } from "@/backend/lib/shop/fulfilment";

// POST /api/v1/orders/:id/refund { reason } — ops desk only, once money has moved (MFS paid or later, COD delivered).
// Posts the reverse (the money goes back through the MFS), returns the stock, order → refunded.
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]/refund">) => {
  const me = await requireRole("admin");
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  const { reason } = await readJson(req, refundBody);
  return ok(await refundOrder(me, id.data, reason));
});
