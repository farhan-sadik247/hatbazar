// Super admin: an ops desk account (role 'admin') with the super_admin flag
// (migration core_super_admin). Who it is comes only from the environment (SUPERADMIN_* in
// .env.local), never from the code. No "server-only" here: the setup script and the seed use it too.
//
// The wallet id is private to the super admin: the database masks it to 'super-admin' in the audit
// log and order history, and the API leaves super admin rows out of every list for anyone else.

import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CITIES, type City } from "./config";
import { hashPin } from "./crypto";
import { ekyc } from "./kyc";
import { writeAudit } from "./record";

export type SuperAdminConfig = { walletId: string; pin: string; name: string; city: City };

const WALLET_RE = /^01[3-9]\d{8}$/;
const PIN_RE = /^\d{4,5}$/;

/**
 * Reads SUPERADMIN_WALLET_ID, SUPERADMIN_PIN, SUPERADMIN_NAME (optional), SUPERADMIN_CITY (optional).
 * Returns null when no wallet id is set (the super admin is optional). Throws with a message that
 * never repeats the values, so a mistake cannot print the number or the PIN.
 */
export function superAdminConfig(env: Record<string, string | undefined>): SuperAdminConfig | null {
  const walletId = env.SUPERADMIN_WALLET_ID?.trim();
  if (!walletId) return null;
  const pin = env.SUPERADMIN_PIN?.trim() ?? "";
  const name = env.SUPERADMIN_NAME?.trim() || "Super Admin";
  const city = (env.SUPERADMIN_CITY?.trim() || "Dhaka") as City;
  if (!WALLET_RE.test(walletId)) throw new Error("SUPERADMIN_WALLET_ID must be an 11-digit mobile number starting 013–019.");
  if (!PIN_RE.test(pin)) throw new Error("SUPERADMIN_PIN must be 4 or 5 digits.");
  if (name.length < 3 || name.length > 80) throw new Error("SUPERADMIN_NAME must be 3 to 80 characters.");
  if (!(CITIES as readonly string[]).includes(city)) throw new Error(`SUPERADMIN_CITY must be one of: ${CITIES.join(", ")}.`);
  return { walletId, pin, name, city };
}

/** For console output only: 017••••••97. */
export function maskWalletId(id: string): string {
  return id.length === 11 ? `${id.slice(0, 3)}••••••${id.slice(-2)}` : "•••";
}

/** An invented 13-digit NID for the mock e-KYC (never ends in 13 = sanction, or 00 = partial). */
function inventedNid(): string {
  let nid = "";
  do {
    nid = "19" + Array.from({ length: 11 }, () => randomInt(10)).join("");
  } while (nid.endsWith("13") || nid.endsWith("00"));
  return nid;
}

/**
 * Creates the super admin, or updates its name, city and PIN when it exists.
 * The flag is set before any audit line is written, so even the setup line is masked.
 * Refuses a wallet id that belongs to a non-admin account.
 */
export async function ensureSuperAdmin(client: SupabaseClient, cfg: SuperAdminConfig): Promise<"created" | "updated"> {
  const { data: existing, error } = await client.from("users").select("id, role, super_admin").eq("wallet_id", cfg.walletId).maybeSingle();
  if (error) throw new Error(error.message);
  const { salt, hash } = hashPin(cfg.pin);

  if (existing) {
    if (existing.role !== "admin") throw new Error("That wallet id already belongs to a non-admin account. Use another number.");
    const { error: uerr } = await client
      .from("users")
      .update({ super_admin: true, name: cfg.name, city: cfg.city, pin_salt: salt, pin_hash: hash })
      .eq("id", existing.id);
    if (uerr) throw new Error(uerr.message);
    await writeAudit(client, "setup", "super_admin_updated", { detail: "super admin name, city and PIN set from the environment" });
    return "updated";
  }

  const kyc = ekyc(inventedNid());
  if (!kyc.ok) throw new Error("Could not make an invented NID for the mock e-KYC.");
  const { data: id, error: rerr } = await client.rpc("register_user", {
    p_wallet_id: cfg.walletId,
    p_name: cfg.name,
    p_role: "admin",
    p_city: cfg.city,
    p_tier: kyc.tier,
    p_masked_id: kyc.maskedId,
    p_consent: true,
    p_pin_salt: salt,
    p_pin_hash: hash,
    p_fingerprint: kyc.fingerprint,
    p_match: kyc.match,
  });
  if (rerr) throw new Error(rerr.message.includes("wallet_taken") ? "That wallet id is already taken." : rerr.message);
  const { error: ferr } = await client.from("users").update({ super_admin: true }).eq("id", id as string);
  if (ferr) throw new Error(ferr.message);
  await writeAudit(client, "setup", "super_admin_created", { detail: "super admin account opened from the environment" });
  return "created";
}

/** Whether this signed-in user is a super admin (read from the database on each call, never cached). */
export async function isSuperAdmin(client: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await client.from("users").select("super_admin").eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.super_admin === true;
}
