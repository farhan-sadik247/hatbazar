import type { NextRequest } from "next/server";
import { handle, ok, readJson, readQuery } from "@/backend/lib/core/http";
import { bagAddBody, bagQuery } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { addToBag, emptyBag, viewBags } from "@/backend/lib/shop/bag";

// GET /api/v1/bag?store=shop|market — your bags (Store and Bazar), lines, subtotal, anything to fix.
export const GET = handle(async (req: NextRequest) => {
  const me = await requireRole("customer");
  const { store } = readQuery(req, bagQuery);
  return ok(await viewBags(me, store));
});

// POST /api/v1/bag { product_id, qty } — add to the right bag. 404 not on sale · 409 bag_other_seller
// (a Bazar bag holds one seller) · 422 not_enough_stock / qty_limit (20 per line).
export const POST = handle(async (req: NextRequest) => {
  const me = await requireRole("customer");
  const body = await readJson(req, bagAddBody);
  return ok(await addToBag(me, body.product_id, body.qty));
});

// DELETE /api/v1/bag?store=market — empty one bag (or both without store).
export const DELETE = handle(async (req: NextRequest) => {
  const me = await requireRole("customer");
  const { store } = readQuery(req, bagQuery);
  return ok(await emptyBag(me, store));
});
