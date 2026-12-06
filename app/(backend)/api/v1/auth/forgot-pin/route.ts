import { AUTH } from "@/backend/lib/core/config";
import { handle, ok, readJson } from "@/backend/lib/core/http";
import { startPinReset } from "@/backend/lib/core/pin";
import { forgotPinBody } from "@/backend/lib/core/schemas";
import { deviceId, getSession } from "@/backend/lib/core/session";

// POST /api/v1/auth/forgot-pin — reset step 1: wallet id + the NID given at sign-up. Issues a one-time code.
// Test money has no SMS, so the code is returned here (the "mock SMS").
export const POST = handle(async (req: Request) => {
  const body = await readJson(req, forgotPinBody);
  const session = await getSession();
  const { otp } = await startPinReset(session, body, await deviceId());
  return ok({
    status: "otp_required",
    next: "POST /api/v1/auth/reset-pin",
    expires_in: AUTH.otpTtlSeconds,
    ...(AUTH.showOtp ? { mock_sms: { otp, note: "Shown because test money has no SMS gateway." } } : {}),
  });
});
