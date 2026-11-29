// PIN and one-time-code hashing. Pure Node crypto, no database, so it can be unit-tested.
// The PIN and the code are never stored, logged or returned: only these hashes are.
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";

const PIN_RE = /^\d{4,5}$/;

export function hashPin(pin: string, salt = randomBytes(16).toString("hex")) {
  return { salt, hash: scryptSync(pin, salt, 32).toString("hex") };
}

export function pinMatches(pin: string, salt: string, hash: string): boolean {
  if (!PIN_RE.test(pin) || !/^[0-9a-f]{64}$/.test(hash)) return false;
  return timingSafeEqual(scryptSync(pin, salt, 32), Buffer.from(hash, "hex"));
}

/** A 6-digit code, uniformly random. */
export function newOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** The code is hashed with the user id, so the same code for two users gives two hashes. */
export function otpHash(userId: string, code: string): string {
  return createHash("sha256").update(`${userId}:${code}`).digest("hex");
}

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

export function newDeviceId(): string {
  return randomBytes(8).toString("hex");
}
