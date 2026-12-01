import type { NextRequest } from "next/server";
import { ApiError, handle, ok } from "@/backend/lib/core/http";
import { productIdParam } from "@/backend/lib/core/schemas";
import { getProduct } from "@/backend/lib/shop/catalogue";

// GET /api/v1/catalogue/:id — one product on sale. Public.
export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/catalogue/[id]">) => {
  const parsed = productIdParam.safeParse((await ctx.params).id);
  if (!parsed.success) throw new ApiError(404, "product_not_found", "No such product.");
  return ok(await getProduct(parsed.data));
});
