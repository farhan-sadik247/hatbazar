import { AUTH } from "@/backend/lib/core/config";
import { loginWithPin } from "@/backend/lib/core/auth";
import { handle, ok, readJson } from "@/backend/lib/core/http";
import { loginBody } from "@/backend/lib/core/schemas";
import { deviceId, getSession } from "@/backend/lib/core/session";

// POST /api/v1/auth/login — step 1: wallet id + PIN. Issues a one-time code.
// Test money has no SMS, so the code is returned here (the "mock SMS").
export const POST = handle(async (req: Request) => {
  const body = await readJson(req, loginBody);
  const session = await getSession();
  const { otp } = await loginWithPin(session, body, await deviceId());
  return ok({
    status: "otp_required",
    next: "POST /api/v1/auth/verify-otp",
    expires_in: AUTH.otpTtlSeconds,
    ...(AUTH.showOtp ? { mock_sms: { otp, note: "Shown because test money has no SMS gateway." } } : {}),
  });
});
