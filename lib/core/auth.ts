import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { AUTH } from "./config";
import { hashPin, newOtp, otpHash, pinMatches } from "./crypto";
import { ApiError } from "./http";
import { ekyc } from "./kyc";
import type { LoginBody, RegisterBody } from "./schemas";
import type { Session } from "./session";

export type PublicUser = {
  wallet_id: string;
  name: string;
  role: string;
  city: string;
  tier: string;
  masked_id: string | null;
};

const PUBLIC_COLUMNS = "id, wallet_id, name, role, city, tier, masked_id";

function toPublic(u: Record<string, unknown>): PublicUser {
  return {
    wallet_id: String(u.wallet_id),
    name: String(u.name),
    role: String(u.role),
    city: String(u.city),
    tier: String(u.tier),
    masked_id: (u.masked_id as string | null) ?? null,
  };
}

/** Register a customer wallet with mock e-KYC. Agents, merchants and sellers are created by the seed. */
export async function register(body: RegisterBody): Promise<PublicUser> {
  const kyc = ekyc(body.nid);
  if (!kyc.ok) {
    await audit(body.wallet_id, "kyc_refused", {
      detail: kyc.reason === "sanction" ? "sanction check did not clear" : "NID format not accepted",
    });
    throw new ApiError(422, "kyc_refused", kyc.message, { nid: kyc.message });
  }
  const { salt, hash } = hashPin(body.pin);
  const { error } = await db().rpc("register_user", {
    p_wallet_id: body.wallet_id,
    p_name: body.name,
    p_role: "customer",
    p_city: body.city,
    p_tier: kyc.tier,
    p_masked_id: kyc.maskedId,
    p_consent: true,
    p_pin_salt: salt,
    p_pin_hash: hash,
    p_fingerprint: kyc.fingerprint,
    p_match: kyc.match,
  });
  if (error) {
    if (error.message.includes("wallet_taken")) {
      throw new ApiError(409, "wallet_taken", "A wallet with this number already exists. Sign in instead.", {
        wallet_id: "A wallet with this number already exists.",
      });
    }
    throw new Error(error.message);
  }
  await audit(body.wallet_id, "wallet_opened", { detail: `customer, ${body.city}, tier ${kyc.tier}, e-KYC ${kyc.match}` });
  return {
    wallet_id: body.wallet_id,
    name: body.name.trim(),
    role: "customer",
    city: body.city,
    tier: kyc.tier,
    masked_id: kyc.maskedId,
  };
}

/** Issue a code through the database so the send counter and tries cannot be raced or reset. */
async function issueOtp(userId: string, fresh: boolean): Promise<string> {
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

/** Step 1: wallet id + PIN. On success a one-time code is issued and the session waits for it. */
export async function loginWithPin(session: Session, body: LoginBody, device: string): Promise<{ otp: string }> {
  // Reserve this attempt under a per-wallet lock before checking the PIN (see core_auth_hardening.sql).
  const { data: gate, error: gerr } = await db()
    .rpc("pin_gate", {
      p_wallet_id: body.wallet_id,
      p_device: device,
      p_window_minutes: AUTH.pinWindowMinutes,
      p_device_max: AUTH.pinDeviceMax,
      p_wallet_max: AUTH.pinWalletMax,
      p_ceiling: AUTH.pinCeiling,
    })
    .single<{ allowed: boolean; reason: string | null; reservation_id: number | null }>();
  if (gerr) throw new Error(gerr.message);
  if (!gate.allowed) {
    await audit(body.wallet_id, "login_locked", {
      detail:
        gate.reason === "device"
          ? "too many wrong PINs from this device"
          : gate.reason === "ceiling"
            ? "too many wrong PINs on this wallet from all devices"
            : "too many wrong PINs; new devices blocked",
    });
    throw new ApiError(429, "too_many_attempts", `Too many wrong PINs. Wait ${AUTH.pinWindowMinutes} minutes and try again.`);
  }

  const { data: user, error } = await db()
    .from("users")
    .select("id, wallet_id, pin_salt, pin_hash")
    .eq("wallet_id", body.wallet_id)
    .maybeSingle();
  if (error) throw new Error(error.message);

  if (!user || !pinMatches(body.pin, user.pin_salt, user.pin_hash)) {
    // The reservation stays and counts as one failure.
    await audit(body.wallet_id, "login_pin_failed", { detail: user ? "wrong PIN" : "unknown wallet id" });
    // Same answer either way, so the API does not reveal which wallet ids exist.
    throw new ApiError(401, "invalid_credentials", "The wallet id or PIN is not right. Check both and try again.");
  }

  // Right PIN: this attempt is not a failure.
  if (gate.reservation_id !== null) {
    const { error: okErr } = await db().rpc("pin_ok", { p_reservation_id: gate.reservation_id });
    if (okErr) throw new Error(okErr.message);
  }

  const code = await issueOtp(user.id, true);
  session.userId = undefined;
  session.walletId = undefined;
  session.role = undefined;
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
