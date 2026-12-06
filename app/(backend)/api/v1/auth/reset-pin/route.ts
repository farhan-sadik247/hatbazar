import { handle, ok, readJson } from "@/backend/lib/core/http";
import { finishPinReset } from "@/backend/lib/core/pin";
import { resetPinBody } from "@/backend/lib/core/schemas";
import { getSession } from "@/backend/lib/core/session";

// POST /api/v1/auth/reset-pin — reset step 2: the one-time code and the new PIN (twice). Sign in afterwards.
export const POST = handle(async (req: Request) => {
  const body = await readJson(req, resetPinBody);
  const session = await getSession();
  const { wallet_id } = await finishPinReset(session, body);
  return ok({ status: "pin_reset", wallet_id, next: "POST /api/v1/auth/login" });
});
