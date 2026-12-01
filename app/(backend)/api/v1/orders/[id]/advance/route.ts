import type { NextRequest } from "next/server";
import { ApiError, handle, ok, readJson } from "@/backend/lib/core/http";
import { advanceBody, orderIdParam } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { advanceOrder } from "@/backend/lib/shop/fulfilment";

// POST /api/v1/orders/:id/advance { to } — one step: packed → out_for_delivery → delivered.
// Ops desk: any order (delivered posts the COD cash or releases Bazar escrow).
// Bazar seller: own orders, packed and out_for_delivery only. 409 bad_move names the next step.
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]/advance">) => {
  const me = await requireRole("admin", "seller");
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  const { to } = await readJson(req, advanceBody);
  return ok(await advanceOrder(me, id.data, to));
});
