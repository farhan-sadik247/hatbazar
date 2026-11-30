import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { ApiError } from "./errors";
import { getSession } from "./session";

const sha = (s: string) => createHash("sha256").update(s).digest();

/**
 * Who may download the export: the signed-in ops desk, or anyone holding EXPORT_KEY
 * (for Google Sheets' IMPORTDATA, which cannot sign in: ?key=<EXPORT_KEY>).
 * The file holds no personal data, but it is still the whole site's history, so it is not public.
 */
export async function requireExportAccess(req: Request): Promise<string> {
  const key = new URL(req.url).searchParams.get("key");
  const expected = process.env.EXPORT_KEY;
  if (key && expected && expected.length >= 24 && timingSafeEqual(sha(key), sha(expected))) return "export-key";
  const s = await getSession();
  if (s.userId && s.role === "admin") return s.walletId ?? "admin";
  if (key) throw new ApiError(403, "forbidden", "That export key is not right.");
  if (s.userId) throw new ApiError(403, "forbidden", "Only the ops desk can download the export.");
  throw new ApiError(401, "unauthenticated", "Sign in as the ops desk, or add ?key=<EXPORT_KEY> to the link.");
}
