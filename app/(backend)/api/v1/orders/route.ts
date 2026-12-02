import type { NextRequest } from "next/server";
import { handle, ok, readJson, readQuery } from "@/backend/lib/core/http";
import { ordersQuery, placeOrderBody } from "@/backend/lib/core/schemas";
import { channel, requireRole } from "@/backend/lib/core/session";
import { myOrders, placeOrder } from "@/backend/lib/shop/orders";

// GET /api/v1/orders?store=shop — your orders, newest first.
export const GET = handle(async (req: NextRequest) => {
  const me = await requireRole("customer");
  const q = readQuery(req, ordersQuery);
  return ok(await myOrders(me, q.store, q.limit));
});

// POST /api/v1/orders { store, method, city?, address } — place the order from that bag.
// The server prices it from the database. 201 with the order (and, for MFS, the Test MFS payment;
// for HatPay, what to confirm with the PIN at /api/v1/orders/:id/hatpay). 422 insufficient_balance
// if a HatPay order is more than the wallet holds (nothing is ordered).
export const POST = handle(async (req: NextRequest) => {
  const me = await requireRole("customer");
  const body = await readJson(req, placeOrderBody);
  const r = await placeOrder(me, body, await channel(req));
  return ok(r, r.order.status === "held" ? 202 : 201); // 202: held for review (high_cod)
});
