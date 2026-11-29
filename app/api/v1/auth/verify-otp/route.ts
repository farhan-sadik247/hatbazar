import { verifyOtp } from "@/lib/core/auth";
import { handle, ok, readJson } from "@/lib/core/http";
import { verifyOtpBody } from "@/lib/core/schemas";
import { deviceId, getSession } from "@/lib/core/session";

// POST /api/v1/auth/verify-otp — step 2: the 6-digit code. Signs the session in.
export const POST = handle(async (req: Request) => {
  const { otp } = await readJson(req, verifyOtpBody);
  const session = await getSession();
  const user = await verifyOtp(session, otp, await deviceId());
  return ok({ status: "signed_in", user });
});
