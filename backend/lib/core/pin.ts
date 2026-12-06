import "server-only";
// Reset PIN (signed out: wallet id + NID, then a one-time code and the new PIN) and change PIN
// (signed in: the current PIN, then the new one). The PIN, the NID and the code are never stored,
// logged or returned: only the PIN hash, the NID fingerprint and the code hash reach the database.
import { db } from "./db";
import { audit } from "./audit";
import { AUTH } from "./config";
import { hashPin, otpHash } from "./crypto";
import { ApiError } from "./http";
import { nidFingerprint } from "./kyc";
import { attemptOk, checkPin, gateAttempt, issueOtp } from "./auth";
import type { ChangePinBody, ForgotPinBody, ResetPinBody } from "./schemas";
import type { Session } from "./session";

/** Saves the new PIN hash; the database also clears the wrong-PIN count and any unused code. */
async function setPin(userId: string, pin: string): Promise<void> {
  const { salt, hash } = hashPin(pin);
  const { error } = await db().rpc("set_pin", { p_user_id: userId, p_salt: salt, p_hash: hash });
  if (error) throw new Error(error.message);
}

/**
 * Forgot PIN, step 1: wallet id + the NID given when the wallet was opened.
 * A wrong NID counts toward the same wrong-PIN limits as sign-in. On success the session is
 * signed out, holds the reset in progress, and a one-time code is issued.
 */
export async function startPinReset(session: Session, body: ForgotPinBody, device: string): Promise<{ otp: string }> {
  const reservation = await gateAttempt(body.wallet_id, device, "pin_reset_locked");

  const { data: user, error } = await db().from("users").select("id, wallet_id").eq("wallet_id", body.wallet_id).maybeSingle();
  if (error) throw new Error(error.message);

  let matches = false;
  if (user) {
    const { data, error: kerr } = await db().rpc("kyc_nid_matches", { p_user_id: user.id, p_fingerprint: nidFingerprint(body.nid) });
    if (kerr) throw new Error(kerr.message);
    matches = data === true;
  }
  if (!user || !matches) {
    // The reservation stays and counts as one failure.
    await audit(body.wallet_id, "pin_reset_failed", { detail: user ? "NID does not match" : "unknown wallet id" });
    // Same answer either way, so the API does not reveal which wallet ids exist.
    throw new ApiError(401, "invalid_details", "The wallet id or NID is not right. Use the NID you gave when the wallet was opened.");
  }
  await attemptOk(reservation);

  const code = await issueOtp(user.id, true);
  session.userId = undefined;
  session.walletId = undefined;
  session.role = undefined;
  session.pending = undefined;
  session.reset = { userId: user.id, walletId: user.wallet_id, exp: Date.now() + AUTH.otpTtlSeconds * 1000 };
  await session.save();
  await audit(user.wallet_id, "pin_reset_started", { detail: "one-time code issued" });
  return { otp: code };
}

/** Forgot PIN, step 2: the one-time code and the new PIN. The code is checked first, atomically. */
export async function finishPinReset(session: Session, body: ResetPinBody): Promise<{ wallet_id: string }> {
  const r = session.reset;
  if (!r) throw new ApiError(409, "no_reset_in_progress", "Start with POST /api/v1/auth/forgot-pin.");

  const { data: res, error } = await db()
    .rpc("otp_attempt", { p_user_id: r.userId, p_hash: otpHash(r.userId, body.otp), p_max_tries: AUTH.otpMaxTries })
    .single<{ status: "ok" | "invalid" | "locked" | "expired" | "missing"; tries_left: number }>();
  if (error) throw new Error(error.message);

  if (res.status === "invalid") {
    await audit(r.walletId, "pin_reset_otp_failed", { detail: `wrong code, ${res.tries_left} tries left` });
    throw new ApiError(401, "otp_invalid", `That code is not right. ${res.tries_left} tries left.`, { otp: "That code is not right." });
  }
  if (res.status !== "ok") {
    session.reset = undefined;
    await session.save();
    await audit(r.walletId, "pin_reset_otp_failed", { detail: res.status });
    const message =
      res.status === "locked"
        ? `${AUTH.otpMaxTries} wrong codes. Start again with your wallet id and NID.`
        : "This code has expired or was already used. Start again with your wallet id and NID.";
    throw new ApiError(401, "otp_expired", message);
  }

  await setPin(r.userId, body.pin);
  session.reset = undefined;
  await session.save();
  await audit(r.walletId, "pin_reset", { detail: "new PIN set with NID and one-time code" });
  return { wallet_id: r.walletId };
}

/** Change PIN while signed in. A wrong current PIN counts toward the wrong-PIN limits. */
export async function changePin(walletId: string, body: ChangePinBody, device: string): Promise<void> {
  const user = await checkPin(walletId, body.pin, device, "pin_change");
  await setPin(user.id, body.new_pin);
  await audit(walletId, "pin_changed");
}
