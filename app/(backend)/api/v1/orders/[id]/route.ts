import type { NextRequest } from "next/server";
import { ApiError, handle, ok } from "@/backend/lib/core/http";
import { orderIdParam } from "@/backend/lib/core/schemas";
import { requireSession } from "@/backend/lib/core/session";
import { orderDetail } from "@/backend/lib/shop/orders";

// GET /api/v1/orders/:id — items, history, payments and checkout attempts. The buyer, the order's seller or the ops desk.
export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]">) => {
  const me = await requireSession();
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  return ok(await orderDetail(me, id.data));
});
