import type { NextRequest } from "next/server";
import { ApiError, handle, ok, readJson } from "@/backend/lib/core/http";
import { hatpayPayBody, orderIdParam } from "@/backend/lib/core/schemas";
import { channel, deviceId, requireRole } from "@/backend/lib/core/session";
import { hatpayConfirm, hatpayPay } from "@/backend/lib/shop/orders";

// GET /api/v1/orders/:id/hatpay — the confirm screen for an order paid from the HatPay wallet:
// who is paid, the total, the fee (free), the wallet balance before and after. Nothing moves.
export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]/hatpay">) => {
  const me = await requireRole("customer");
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  return ok(await hatpayConfirm(me, id.data));
});

// POST /api/v1/orders/:id/hatpay { pin } — the PIN step. The server checks the PIN (same wrong-PIN
// limits as sign-in), then takes the order total from the buyer's own wallet in one database step.
// 200 paid · 202 held for review (checkout_velocity), nothing taken yet · 422 not enough balance, nothing taken
// 401 wrong PIN · 409 not a HatPay order / not waiting for payment · 429 too many wrong PINs
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]/hatpay">) => {
  const me = await requireRole("customer");
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  const body = await readJson(req, hatpayPayBody);
  const r = await hatpayPay(me, id.data, body.pin, await deviceId(), await channel(req));
  if (r.status === "success") return ok(r);
  if (r.status === "held") return ok(r, 202);
  return ok({ ...r, error: { code: r.rule ?? "insufficient_balance", message: r.reason } }, 422);
});
