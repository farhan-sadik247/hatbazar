import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/backend/lib/core/http";
import { opsOrdersQuery } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { opsOrders } from "@/backend/lib/shop/fulfilment";

// GET /api/v1/ops/orders?store=shop&status=paid&method=cod&limit=50&offset=0 — every order, newest first. Ops desk only.
export const GET = handle(async (req: NextRequest) => {
  await requireRole("admin");
  return ok(await opsOrders(readQuery(req, opsOrdersQuery)));
});
