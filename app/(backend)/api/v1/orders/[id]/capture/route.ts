import type { NextRequest } from "next/server";
import { ApiError, handle, ok, readJson } from "@/backend/lib/core/http";
import { captureBody, orderIdParam } from "@/backend/lib/core/schemas";
import { channel, requireRole } from "@/backend/lib/core/session";
import { capture } from "@/backend/lib/shop/orders";

// POST /api/v1/orders/:id/capture { payment_id } — the return from Test MFS. The server looks the
// payment up itself; only a payment for exactly the order total marks the order paid.
// 200 paid · 202 held for review (checkout_velocity) · 422 failed (payment_declined, amount_mismatch), nothing taken · 409 already used / not paid yet / not payable
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]/capture">) => {
  const me = await requireRole("customer");
  const id = orderIdParam.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "order_not_found", "No such order.");
  const body = await readJson(req, captureBody);
  const r = await capture(me, id.data, body.payment_id, await channel(req));
  if (r.status === "success") return ok(r);
  if (r.status === "held") return ok(r, 202);
  return ok({ ...r, error: { code: r.rule ?? "payment_declined", message: r.reason } }, 422);
});
