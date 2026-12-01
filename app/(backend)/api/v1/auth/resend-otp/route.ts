import { AUTH } from "@/backend/lib/core/config";
import { resendOtp } from "@/backend/lib/core/auth";
import { handle, ok } from "@/backend/lib/core/http";
import { getSession } from "@/backend/lib/core/session";

// POST /api/v1/auth/resend-otp — replace the code for the sign-in in progress.
export const POST = handle(async () => {
  const session = await getSession();
  const { otp } = await resendOtp(session);
  return ok({
    status: "otp_required",
    expires_in: AUTH.otpTtlSeconds,
    ...(AUTH.showOtp ? { mock_sms: { otp, note: "Shown because test money has no SMS gateway." } } : {}),
  });
});
