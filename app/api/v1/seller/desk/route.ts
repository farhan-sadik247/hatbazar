import { handle, ok } from "@/lib/core/http";
import { requireRole } from "@/lib/core/session";
import { sellerDesk } from "@/lib/bazar/seller";

// GET /api/v1/seller/desk — money owed to you, waiting in escrow, COD to collect; orders to pack and send; listings. Sellers only.
export const GET = handle(async () => {
  const me = await requireRole("seller");
  return ok(await sellerDesk(me));
});
