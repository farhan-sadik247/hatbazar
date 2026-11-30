import type { NextRequest } from "next/server";
import { ApiError, handle, ok } from "@/lib/core/http";
import { orderIdParam } from "@/lib/core/schemas";
import { requireSession } from "@/lib/core/session";
import { orderDetail } from "@/lib/shop/orders";

// GET /api/v1/orders/:id — items, history, payments and checkout attempts. The buyer, the order's seller or the ops desk.
export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]">) => {
  const me = await requireSession();
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  return ok(await orderDetail(me, id.data));
});
