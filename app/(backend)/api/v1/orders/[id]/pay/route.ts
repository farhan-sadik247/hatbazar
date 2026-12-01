import type { NextRequest } from "next/server";
import { ApiError, handle, ok } from "@/backend/lib/core/http";
import { orderIdParam } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { payAgain } from "@/backend/lib/shop/orders";

// POST /api/v1/orders/:id/pay — a new Test MFS payment for an order still waiting for payment (after a decline).
export const POST = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]/pay">) => {
  const me = await requireRole("customer");
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  return ok(await payAgain(me, id.data), 201);
});
