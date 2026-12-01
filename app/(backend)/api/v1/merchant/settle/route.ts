import { handle, ok, readJson } from "@/backend/lib/core/http";
import { settleBody } from "@/backend/lib/core/schemas";
import { channel, deviceId, requireRole } from "@/backend/lib/core/session";
import { settleNow, settlePreview } from "@/backend/lib/merchant/desk";

// GET /api/v1/merchant/settle — step 1: unsettled takings, the fee and what reaches the settled balance.
export const GET = handle(async () => {
  const me = await requireRole("merchant");
  return ok(await settlePreview(me));
});

// POST /api/v1/merchant/settle { amount, pin } — step 2: settle exactly the amount shown in step 1.
// 201 settled · 401 wrong PIN · 409 settle_changed (less is unsettled now) · 422 nothing_to_settle
export const POST = handle(async (req: Request) => {
  const me = await requireRole("merchant");
  const body = await readJson(req, settleBody);
  return ok(await settleNow(me, body, await deviceId(), await channel(req)), 201);
});
