import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { AUTH } from "./config";
import { hashPin, newOtp, otpHash, pinMatches, sameHash } from "./crypto";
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

async function recentPinFailures(walletId: string): Promise<number> {
  const since = new Date(Date.now() - AUTH.pinWindowMinutes * 60_000).toISOString();
  const { count, error } = await db()
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("actor", walletId)
    .eq("action", "login_pin_failed")
    .gte("at", since);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function issueOtp(userId: string): Promise<string> {
  const code = newOtp();
  const { error } = await db()
    .from("otps")
    .upsert({
      user_id: userId,
      otp_hash: otpHash(userId, code),
      expires_at: new Date(Date.now() + AUTH.otpTtlSeconds * 1000).toISOString(),
      tries: 0,
    });
  if (error) throw new Error(error.message);
  return code;
}

/** Step 1: wallet id + PIN. On success a one-time code is issued and the session waits for it. */
export async function loginWithPin(session: Session, body: LoginBody): Promise<{ otp: string }> {
  if ((await recentPinFailures(body.wallet_id)) >= AUTH.pinMaxFailures) {
    await audit(body.wallet_id, "login_locked", { detail: `${AUTH.pinMaxFailures} wrong PINs in ${AUTH.pinWindowMinutes} minutes` });
    throw new ApiError(
      429,
      "too_many_attempts",
      `Too many wrong PINs. Wait ${AUTH.pinWindowMinutes} minutes and try again.`,
    );
  }

  const { data: user, error } = await db()
    .from("users")
    .select("id, wallet_id, pin_salt, pin_hash")
    .eq("wallet_id", body.wallet_id)
    .maybeSingle();
  if (error) throw new Error(error.message);

  if (!user || !pinMatches(body.pin, user.pin_salt, user.pin_hash)) {
    await audit(body.wallet_id, "login_pin_failed", { detail: user ? "wrong PIN" : "unknown wallet id" });
    // Same answer either way, so the API does not reveal which wallet ids exist.
    throw new ApiError(401, "invalid_credentials", "The wallet id or PIN is not right. Check both and try again.");
  }

  const code = await issueOtp(user.id);
  session.userId = undefined;
  session.walletId = undefined;
  session.role = undefined;
  session.pending = { userId: user.id, walletId: user.wallet_id, exp: Date.now() + AUTH.otpTtlSeconds * 1000 };
  await session.save();
  await audit(user.wallet_id, "login_pin_ok", { detail: "one-time code issued" });
  return { otp: code };
}

/** Issue a fresh code for the sign-in in progress. */
export async function resendOtp(session: Session): Promise<{ otp: string }> {
  const p = session.pending;
  if (!p) throw new ApiError(409, "no_login_in_progress", "Start with POST /api/v1/auth/login.");
  const code = await issueOtp(p.userId);
  session.pending = { ...p, exp: Date.now() + AUTH.otpTtlSeconds * 1000 };
  await session.save();
  await audit(p.walletId, "otp_resent");
  return { otp: code };
}

/** Step 2: the one-time code. On success the session is signed in; the code is deleted. */
export async function verifyOtp(session: Session, code: string, device: string): Promise<PublicUser> {
  const p = session.pending;
  if (!p) throw new ApiError(409, "no_login_in_progress", "Start with POST /api/v1/auth/login.");

  const { data: row, error } = await db().from("otps").select("*").eq("user_id", p.userId).maybeSingle();
  if (error) throw new Error(error.message);

  const restart = async (message: string) => {
    await db().from("otps").delete().eq("user_id", p.userId);
    session.pending = undefined;
    await session.save();
    throw new ApiError(401, "otp_expired", message);
  };

  if (!row) return restart("This code has expired or was already used. Sign in again for a new code.");
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await audit(p.walletId, "login_otp_failed", { detail: "expired" });
    return restart("This code has expired. Sign in again for a new code.");
  }
  if (!sameHash(row.otp_hash, otpHash(p.userId, code))) {
    const tries = row.tries + 1;
    await audit(p.walletId, "login_otp_failed", { detail: `wrong code, try ${tries} of ${AUTH.otpMaxTries}` });
    if (tries >= AUTH.otpMaxTries) {
      return restart(`${AUTH.otpMaxTries} wrong codes. Sign in again for a new code.`);
    }
    await db().from("otps").update({ tries }).eq("user_id", p.userId);
    throw new ApiError(401, "otp_invalid", `That code is not right. ${AUTH.otpMaxTries - tries} tries left.`, {
      otp: "That code is not right.",
    });
  }

  // Correct: the code is used up.
  await db().from("otps").delete().eq("user_id", p.userId);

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
