import type { NextRequest } from "next/server";
import { ApiError, handle, ok, readJson } from "@/lib/core/http";
import { mockPayBody, paymentId } from "@/lib/core/schemas";
import { requireSession } from "@/lib/core/session";
import { mockPaySubmit } from "@/lib/shop/orders";

// POST /api/mock-mfs/payments/:id/pay { msisdn, pin, mode } — Test MFS (mock provider): approve or decline
// with the test MFS number and PIN. mode: normal | short (Tk 100 less) | decline. Each payment is decided once.
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/mock-mfs/payments/[id]/pay">) => {
  const me = await requireSession();
  const id = paymentId.safeParse((await ctx.params).id);
  if (!id.success) throw new ApiError(404, "payment_not_found", "No such payment.");
  const body = await readJson(req, mockPayBody);
  return ok(await mockPaySubmit(me, id.data, body));
});
