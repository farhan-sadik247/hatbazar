import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/backend/lib/core/db";
import { ApiError, handle, ok } from "@/backend/lib/core/http";
import { settleAllShops } from "@/backend/lib/merchant/settlement";

const sha = (s: string) => createHash("sha256").update(s).digest();

// GET /api/cron/settle — the evening job (vercel.json, 21:30 Bangladesh time): settle every shop.
// Vercel Cron calls it with "Authorization: Bearer <CRON_SECRET>". Anyone else gets 401.
export const GET = handle(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || secret.length < 24 || !given || !timingSafeEqual(sha(given), sha(secret))) {
    throw new ApiError(401, "unauthenticated", "This job runs only from the scheduler.");
  }
  return ok(await settleAllShops(db(), "system"));
});
