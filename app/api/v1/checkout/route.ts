import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/lib/core/http";
import { checkoutQuery } from "@/lib/core/schemas";
import { requireRole } from "@/lib/core/session";
import { checkoutPreview } from "@/lib/shop/orders";

// GET /api/v1/checkout?store=shop&method=mfs&city=Dhaka — the bag priced by the server before ordering:
// subtotal, delivery, COD charge, total, and anything to fix first. Customers only.
export const GET = handle(async (req: NextRequest) => {
  const me = await requireRole("customer");
  const q = readQuery(req, checkoutQuery);
  return ok(await checkoutPreview(me, q.store, q.method, q.city));
});
