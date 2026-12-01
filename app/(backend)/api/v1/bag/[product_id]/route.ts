import type { NextRequest } from "next/server";
import { ApiError, handle, ok, readJson } from "@/backend/lib/core/http";
import { bagSetBody, productIdParam } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { setBagQty } from "@/backend/lib/shop/bag";

// PATCH /api/v1/bag/:product_id { qty } — set the quantity of a line; 0 removes it.
export const PATCH = handle(async (req: NextRequest, ctx: RouteContext<"/api/v1/bag/[product_id]">) => {
  const me = await requireRole("customer");
  const parsed = productIdParam.safeParse((await ctx.params).product_id);
  if (!parsed.success) throw new ApiError(404, "product_not_found", "No such product.");
  const body = await readJson(req, bagSetBody);
  return ok(await setBagQty(me, parsed.data, body.qty));
});
