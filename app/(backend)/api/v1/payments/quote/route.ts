import { handle, ok, readJson } from "@/backend/lib/core/http";
import { quoteBody } from "@/backend/lib/core/schemas";
import { channel, requireSession } from "@/backend/lib/core/session";
import { createQuote } from "@/backend/lib/wallet/payments";

// POST /api/v1/payments/quote — step 1 of every payment: amount, fee and total. Nothing moves.
// type: send | cash_out | merchant_pay (customer) or cash_in (agent).
export const POST = handle(async (req: Request) => {
  const me = await requireSession();
  const body = await readJson(req, quoteBody);
  return ok(await createQuote(me, body, await channel(req)), 201);
});
