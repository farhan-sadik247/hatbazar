import "server-only";
import { cookies } from "next/headers";
import { getIronSession, type IronSession } from "iron-session";
import { AUTH } from "./config";
import { ApiError } from "./http";
import { newDeviceId } from "./crypto";

/** What the encrypted session cookie holds. Never a PIN, a code or a key. */
export type SessionData = {
  /** Signed-in user. */
  userId?: string;
  walletId?: string;
  role?: string;
  /** Between the PIN step and the code step. */
  pending?: { userId: string; walletId: string; exp: number };
  /** Forgot PIN: between the NID step and the code + new PIN step. */
  reset?: { userId: string; walletId: string; exp: number };
};

export type Session = IronSession<SessionData>;

function options() {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) {
    throw new Error("SESSION_SECRET must be set in .env.local and be at least 32 characters.");
  }
  return {
    cookieName: "hb_session",
    password,
    ttl: AUTH.sessionHours * 3600,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  };
}

export async function getSession(): Promise<Session> {
  return getIronSession<SessionData>(await cookies(), options());
}

/** The signed-in user's session, or a 401. */
export async function requireSession(): Promise<Session & Required<Pick<SessionData, "userId" | "walletId" | "role">>> {
  const s = await getSession();
  if (!s.userId || !s.walletId || !s.role) {
    throw new ApiError(401, "unauthenticated", "Sign in first: POST /api/v1/auth/login, then /auth/verify-otp.");
  }
  return s as Session & Required<Pick<SessionData, "userId" | "walletId" | "role">>;
}

/** The signed-in session, but only for the given roles (403 otherwise). */
export async function requireRole(...roles: string[]) {
  const s = await requireSession();
  if (!roles.includes(s.role)) {
    const need = roles.join(" or ");
    const article = /^[aeiou]/.test(need) ? "an" : "a";
    throw new ApiError(403, "forbidden", `This needs ${article} ${need} account. You are signed in as ${s.role}.`);
  }
  return s;
}

/**
 * Which channel a payment comes from, for the export: "app" from the installed wallet,
 * "web" from a browser tab. Set by the front end (cookie hb_channel) or by a client
 * such as Postman (header X-Channel: app). Anything else counts as web.
 */
export async function channel(req: Request): Promise<"app" | "web"> {
  if ((req.headers.get("x-channel") ?? "").toLowerCase() === "app") return "app";
  const jar = await cookies();
  return jar.get("hb_channel")?.value === "app" ? "app" : "web";
}

/**
 * A stable id for this browser or Postman client, used by the new-device rule.
 * Kept in its own long-lived cookie; it identifies the device, not the person.
 */
export async function deviceId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get("hb_device")?.value;
  if (existing && /^[0-9a-f]{16}$/.test(existing)) return existing;
  const id = newDeviceId();
  jar.set("hb_device", id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 24 * 3600,
  });
  return id;
}
