// Mock e-KYC (same rule for every group, see docs/STACK.md §5).
// The NID is used once to make a fingerprint and a masked id, then dropped.
import { createHash } from "node:crypto";

export type KycResult =
  | { ok: true; fingerprint: string; match: "match" | "partial"; tier: "full" | "basic"; maskedId: string }
  | { ok: false; reason: "format" | "sanction"; message: string };

export function ekyc(nidInput: string): KycResult {
  const nid = String(nidInput ?? "").replace(/\D/g, "");
  if (![10, 13, 17].includes(nid.length)) {
    return { ok: false, reason: "format", message: "Enter an invented NID of 10, 13 or 17 digits." };
  }
  if (nid.endsWith("13")) {
    return {
      ok: false,
      reason: "sanction",
      message: "The e-KYC sanction check did not clear this number. Use another invented number.",
    };
  }
  const partial = nid.endsWith("00");
  return {
    ok: true,
    fingerprint: createHash("sha256").update(`hatbazar-kyc:${nid}`).digest("hex"),
    match: partial ? "partial" : "match",
    tier: partial ? "basic" : "full",
    maskedId: `****-****-${nid.slice(-4)}`,
  };
}
