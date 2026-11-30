import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/lib/core/http";
import { sellerOrdersQuery } from "@/lib/core/schemas";
import { requireRole } from "@/lib/core/session";
import { sellerOrders } from "@/lib/bazar/seller";

// GET /api/v1/seller/orders?status=paid — your Bazar orders with items, where to deliver, your share.
// Move them with POST /api/v1/orders/:id/advance (packed, out_for_delivery). Sellers only.
export const GET = handle(async (req: NextRequest) => {
  const me = await requireRole("seller");
  const q = readQuery(req, sellerOrdersQuery);
  return ok(await sellerOrders(me, q.status, q.limit));
});
