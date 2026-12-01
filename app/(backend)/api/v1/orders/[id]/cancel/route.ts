import type { NextRequest } from "next/server";
import { ApiError, handle, ok, readJson } from "@/backend/lib/core/http";
import { cancelBody, orderIdParam } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { cancelOrder } from "@/backend/lib/shop/fulfilment";

// POST /api/v1/orders/:id/cancel { reason? } — only while no money has moved; the stock goes back.
// The buyer: own order waiting for payment, or COD placed. The ops desk: also COD packed / out for delivery.
// A paid order is refunded instead (409 cannot_cancel says so).
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]/cancel">) => {
  const me = await requireRole("customer", "admin");
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  const { reason } = await readJson(req, cancelBody);
  return ok(await cancelOrder(me, id.data, reason));
});
