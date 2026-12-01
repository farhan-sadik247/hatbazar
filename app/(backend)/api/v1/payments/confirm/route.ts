import { handle, ok, readJson } from "@/backend/lib/core/http";
import { confirmBody } from "@/backend/lib/core/schemas";
import { deviceId, requireSession } from "@/backend/lib/core/session";
import { confirmQuote } from "@/backend/lib/wallet/payments";

// POST /api/v1/payments/confirm — step 2: the PIN. Uses the quote once.
// 201 posted · 202 held for review (velocity, cashout_after_cashin, amount_spike)
// 422 refused and recorded, nothing moved (daily_send_limit, not enough balance)
export const POST = handle(async (req: Request) => {
  const me = await requireSession();
  const body = await readJson(req, confirmBody);
  const result = await confirmQuote(me, body, await deviceId());
  if (result.status === "success") return ok(result, 201);
  if (result.status === "held") return ok(result, 202);
  const code = result.rule ?? (result.reason?.startsWith("Not enough") ? "insufficient_balance" : "refused");
  return ok({ ...result, error: { code, message: result.reason } }, 422);
});
