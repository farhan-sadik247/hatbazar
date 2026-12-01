import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/backend/lib/core/http";
import { sellerOrdersQuery } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { sellerOrders } from "@/backend/lib/bazar/seller";

// GET /api/v1/seller/orders?status=paid — your Bazar orders with items, where to deliver, your share.
// Move them with POST /api/v1/orders/:id/advance (packed, out_for_delivery). Sellers only.
export const GET = handle(async (req: NextRequest) => {
  const me = await requireRole("seller");
  const q = readQuery(req, sellerOrdersQuery);
  return ok(await sellerOrders(me, q.status, q.limit));
});
