import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/backend/lib/core/http";
import { merchantQrQuery } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { merchantQr } from "@/backend/lib/merchant/desk";

// GET /api/v1/merchant/qr?amount=120&format=svg — the shop's "show this to pay" QR. Merchant only.
// JSON by default (code, name, link, svg); format=svg returns the image itself, for printing.
export const GET = handle(async (req: NextRequest) => {
  const me = await requireRole("merchant");
  const { amount, format } = readQuery(req, merchantQrQuery);
  const qr = await merchantQr(me, req.nextUrl.origin, amount);
  if (format === "svg") {
    return new Response(qr.svg, { headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return ok(qr);
});
