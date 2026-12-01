import type { NextRequest } from "next/server";
import { ApiError, handle, ok } from "@/backend/lib/core/http";
import { orderIdParam } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { confirmReceived } from "@/backend/lib/shop/fulfilment";

// POST /api/v1/orders/:id/received — the buyer confirms a Bazar order arrived ("I received it").
// Only when it is out for delivery. Releases the escrow to the seller (minus commission).
export const POST = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]/received">) => {
  const me = await requireRole("customer");
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  return ok(await confirmReceived(me, id.data));
});
