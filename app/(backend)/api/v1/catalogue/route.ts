import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { handle, ok, readQuery } from "@/backend/lib/core/http";
import { catalogueQuery } from "@/backend/lib/core/schemas";
import { listProducts } from "@/backend/lib/shop/catalogue";

// GET /api/v1/catalogue?store=shop|market&q=tea&category=Grocery&seller=S-01611000001&in_stock=1
// Products on sale, in catalogue order. Public: no sign-in needed to browse.
export const GET = handle(async (req: NextRequest) => {
  await connection();
  return ok(await listProducts(readQuery(req, catalogueQuery)));
});
