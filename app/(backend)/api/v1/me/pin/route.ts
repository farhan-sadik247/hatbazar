import { handle, ok, readJson } from "@/backend/lib/core/http";
import { changePin } from "@/backend/lib/core/pin";
import { changePinBody } from "@/backend/lib/core/schemas";
import { deviceId, requireSession } from "@/backend/lib/core/session";

// POST /api/v1/me/pin — change the PIN while signed in: the current PIN, then the new one twice.
export const POST = handle(async (req: Request) => {
  const session = await requireSession();
  const body = await readJson(req, changePinBody);
  await changePin(session.walletId, body, await deviceId());
  return ok({ status: "pin_changed" });
});
