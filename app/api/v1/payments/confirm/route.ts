import { handle, ok, readJson } from "@/lib/core/http";
import { confirmBody } from "@/lib/core/schemas";
import { deviceId, requireSession } from "@/lib/core/session";
import { confirmQuote } from "@/lib/wallet/payments";

// POST /api/v1/payments/confirm — step 2: the PIN. Uses the quote once.
// 201 posted · 202 held for review (step 4 rules) · 422 refused (recorded, nothing moved).
export const POST = handle(async (req: Request) => {
  const me = await requireSession();
  const body = await readJson(req, confirmBody);
  const result = await confirmQuote(me, body, await deviceId());
  if (result.status === "success") return ok(result, 201);
  if (result.status === "held") return ok(result, 202);
  return ok(
    { ...result, error: { code: result.reason?.startsWith("Not enough") ? "insufficient_balance" : "refused", message: result.reason } },
    422,
  );
});
