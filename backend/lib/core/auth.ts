import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { AUTH } from "./config";
import { newOtp, otpHash, pinMatches } from "./crypto";
import { ApiError } from "./http";
import type { LoginBody, RegisterBody } from "./schemas";
import type { Session } from "./session";
import { createUser, type PublicUser } from "./users";

export type { PublicUser };

const PUBLIC_COLUMNS = "id, wallet_id, name, role, city, tier, masked_id, super_admin";

function toPublic(u: Record<string, unknown>): PublicUser {
  return {
    wallet_id: String(u.wallet_id),
    name: String(u.name),
    role: String(u.role),
    city: String(u.city),
    tier: String(u.tier),
    masked_id: (u.masked_id as string | null) ?? null,
    super_admin: u.super_admin === true,
  };
}

/** Register a customer wallet with mock e-KYC. Agents, merchants and sellers are created by the ops desk. */
export async function register(body: RegisterBody): Promise<PublicUser> {
  return createUser(db(), { ...body, role: "customer" }, body.wallet_id);
}

/** Issue a code through the database so the send counter and tries cannot be raced or reset. */
export async function issueOtp(userId: string, fresh: boolean): Promise<string> {
  const code = newOtp();
  const { data, error } = await db().rpc("otp_issue", {
    p_user_id: userId,
    p_hash: otpHash(userId, code),
    p_ttl_seconds: AUTH.otpTtlSeconds,
    p_fresh: fresh,
    p_max_sends: AUTH.otpMaxSends,
  });
  if (error) throw new Error(error.message);
  if (data === "no_login") {
    throw new ApiError(409, "no_login_in_progress", "There is no code to resend. Start with POST /api/v1/auth/login.");
  }
  if (data === "too_many_sends") {
    throw new ApiError(429, "too_many_codes", `${AUTH.otpMaxSends} codes were sent. Sign in again with your PIN.`);
  }
  return code;
}

/**
 * Reserves one attempt under the shared wrong-PIN limits (core_auth_hardening + core_pin_cap) before
 * a secret is checked. The reservation counts as a failure unless attemptOk() removes it.
 * Used for the PIN (sign-in, payments, PIN change) and for the NID in Forgot PIN, so all of them
 * count toward the same limits. Throws 429 when a limit is reached.
 */
export async function gateAttempt(walletId: string, device: string, lockedAction: string): Promise<number | null> {
  // Reserve this attempt under a per-wallet lock before checking the secret.
  const { data: gate, error: gerr } = await db()
    .rpc("pin_gate", {
      p_wallet_id: walletId,
      p_device: device,
      p_window_minutes: AUTH.pinWindowMinutes,
      p_device_max: AUTH.pinDeviceMax,
      p_wallet_max: AUTH.pinWalletMax,
      p_ceiling: AUTH.pinCeiling,
    })
    .single<{ allowed: boolean; reason: string | null; reservation_id: number | null }>();
  if (gerr) throw new Error(gerr.message);
  if (!gate.allowed) {
    await audit(walletId, lockedAction, {
      detail:
        gate.reason === "device"
          ? "too many wrong PINs from this device"
          : gate.reason === "ceiling"
            ? "too many wrong PINs on this wallet from all devices"
            : "too many wrong PINs; new devices blocked",
    });
    throw new ApiError(429, "too_many_attempts", `Too many wrong PINs. Wait ${AUTH.pinWindowMinutes} minutes and try again.`);
  }
  return gate.reservation_id;
}

/** The secret was right: this attempt is not a failure. */
export async function attemptOk(reservationId: number | null): Promise<void> {
  if (reservationId === null) return;
  const { error } = await db().rpc("pin_ok", { p_reservation_id: reservationId });
  if (error) throw new Error(error.message);
}

/**
 * Checks a PIN under the shared wrong-PIN limits.
 * Used by sign-in, payment confirmation and PIN change, so all of them count toward the same limits.
 * Returns the user on success; throws 429 when a limit is reached, 401 when the PIN is wrong.
 */
export async function checkPin(
  walletId: string,
  pin: string,
  device: string,
  context: "login" | "payment" | "pin_change",
): Promise<{ id: string; wallet_id: string }> {
  const reservation = await gateAttempt(walletId, device, context === "login" ? "login_locked" : "payment_pin_locked");

  const { data: user, error } = await db()
    .from("users")
    .select("id, wallet_id, pin_salt, pin_hash")
    .eq("wallet_id", walletId)
    .maybeSingle();
  if (error) throw new Error(error.message);

  if (!user || !pinMatches(pin, user.pin_salt, user.pin_hash)) {
    // The reservation stays and counts as one failure.
    if (context === "login") {
      await audit(walletId, "login_pin_failed", { detail: user ? "wrong PIN" : "unknown wallet id" });
      // Same answer either way, so the API does not reveal which wallet ids exist.
      throw new ApiError(401, "invalid_credentials", "The wallet id or PIN is not right. Check both and try again.");
    }
    await audit(walletId, "pin_failed", { detail: context === "pin_change" ? "PIN change" : "payment confirmation" });
    throw new ApiError(401, "wrong_pin", "That PIN is not right.", { pin: "That PIN is not right." });
  }

  // Right PIN: this attempt is not a failure.
  await attemptOk(reservation);
  return { id: user.id, wallet_id: user.wallet_id };
}

/** Step 1: wallet id + PIN. On success a one-time code is issued and the session waits for it. */
export async function loginWithPin(session: Session, body: LoginBody, device: string): Promise<{ otp: string }> {
  const user = await checkPin(body.wallet_id, body.pin, device, "login");
  const code = await issueOtp(user.id, true);
  session.userId = undefined;
  session.walletId = undefined;
  session.role = undefined;
  session.reset = undefined;
  session.pending = { userId: user.id, walletId: user.wallet_id, exp: Date.now() + AUTH.otpTtlSeconds * 1000 };
  await session.save();
  await audit(user.wallet_id, "login_pin_ok", { detail: "one-time code issued" });
  return { otp: code };
}

/** A new code for the sign-in in progress. Wrong-code tries carry over; resends are capped. */
export async function resendOtp(session: Session): Promise<{ otp: string }> {
  const p = session.pending;
  if (!p) throw new ApiError(409, "no_login_in_progress", "Start with POST /api/v1/auth/login.");
  let code: string;
  try {
    code = await issueOtp(p.userId, false);
  } catch (err) {
    if (err instanceof ApiError) {
      session.pending = undefined;
      await session.save();
      await audit(p.walletId, "otp_resend_refused", { detail: err.code });
    }
    throw err;
  }
  session.pending = { ...p, exp: Date.now() + AUTH.otpTtlSeconds * 1000 };
  await session.save();
  await audit(p.walletId, "otp_resent");
  return { otp: code };
}

/** Step 2: the one-time code. Checked atomically in the database; on success the code is deleted. */
export async function verifyOtp(session: Session, code: string, device: string): Promise<PublicUser> {
  const p = session.pending;
  if (!p) throw new ApiError(409, "no_login_in_progress", "Start with POST /api/v1/auth/login.");

  const { data: res, error } = await db()
    .rpc("otp_attempt", { p_user_id: p.userId, p_hash: otpHash(p.userId, code), p_max_tries: AUTH.otpMaxTries })
    .single<{ status: "ok" | "invalid" | "locked" | "expired" | "missing"; tries_left: number }>();
  if (error) throw new Error(error.message);

  if (res.status === "invalid") {
    await audit(p.walletId, "login_otp_failed", { detail: `wrong code, ${res.tries_left} tries left` });
    throw new ApiError(401, "otp_invalid", `That code is not right. ${res.tries_left} tries left.`, {
      otp: "That code is not right.",
    });
  }
  if (res.status !== "ok") {
    session.pending = undefined;
    await session.save();
    await audit(p.walletId, "login_otp_failed", { detail: res.status });
    const message =
      res.status === "locked"
        ? `${AUTH.otpMaxTries} wrong codes. Sign in again with your PIN.`
        : "This code has expired or was already used. Sign in again with your PIN.";
    throw new ApiError(401, "otp_expired", message);
  }

  const { data: user, error: uerr } = await db().from("users").select(PUBLIC_COLUMNS).eq("id", p.userId).single();
  if (uerr) throw new Error(uerr.message);

  await db().from("devices").upsert({ user_id: p.userId, device }, { onConflict: "user_id,device", ignoreDuplicates: true });

  session.pending = undefined;
  session.userId = user.id;
  session.walletId = user.wallet_id;
  session.role = user.role;
  await session.save();
  await audit(user.wallet_id, "login_ok", { detail: `device ${device.slice(0, 6)}` });
  return toPublic(user);
}

export async function logout(session: Session): Promise<void> {
  const who = session.walletId;
  session.destroy();
  if (who) await audit(who, "logout");
}

export async function getUser(userId: string): Promise<PublicUser> {
  const { data, error } = await db().from("users").select(PUBLIC_COLUMNS).eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError(401, "unauthenticated", "This account no longer exists. Sign in again.");
  return toPublic(data);
}
