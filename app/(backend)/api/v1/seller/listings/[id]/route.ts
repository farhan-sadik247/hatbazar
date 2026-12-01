import type { NextRequest } from "next/server";
import { ApiError, handle, ok, readJson } from "@/backend/lib/core/http";
import { listingUpdateBody, productIdParam } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { updateListing } from "@/backend/lib/bazar/seller";

async function listingId(ctx: RouteContext<"/api/v1/seller/listings/[id]">) {
  const id = productIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "listing_not_found", "No such listing.");
  return id.data;
}

// PATCH /api/v1/seller/listings/:id { price?, name?, bn?, blurb?, category?, unit?, active?, add_stock? }
// Your own listing only (another seller's: 404). add_stock adds (negative removes) in one step.
export const PATCH = handle(async (req: NextRequest, ctx: RouteContext<"/api/v1/seller/listings/[id]">) => {
  const me = await requireRole("seller");
  const id = await listingId(ctx);
  const body = await readJson(req, listingUpdateBody);
  return ok(await updateListing(me, id, body));
});

// DELETE /api/v1/seller/listings/:id — take it down (kept for old orders; PATCH { "active": true } puts it back).
export const DELETE = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/seller/listings/[id]">) => {
  const me = await requireRole("seller");
  return ok(await updateListing(me, await listingId(ctx), { active: false }));
});
