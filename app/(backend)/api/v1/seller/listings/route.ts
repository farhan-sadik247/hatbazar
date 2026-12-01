import { handle, ok, readJson } from "@/backend/lib/core/http";
import { listingCreateBody } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { addListing, myListings } from "@/backend/lib/bazar/seller";

// GET /api/v1/seller/listings — all your listings, including taken down. Sellers only.
export const GET = handle(async () => {
  const me = await requireRole("seller");
  return ok(await myListings(me));
});

// POST /api/v1/seller/listings { name, bn, blurb?, category, price, unit, stock } — on sale in the Bazar straight away.
export const POST = handle(async (req: Request) => {
  const me = await requireRole("seller");
  const body = await readJson(req, listingCreateBody);
  return ok(await addListing(me, body), 201);
});
