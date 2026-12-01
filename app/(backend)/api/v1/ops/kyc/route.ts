import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/backend/lib/core/http";
import { kycList } from "@/backend/lib/core/ops";
import { opsKycQuery } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";

// GET /api/v1/ops/kyc?match=partial&role=customer&tier=basic&wallet=…
// Each user with their e-KYC result from the vault (never the NID). Writes a kyc_viewed audit line. Ops desk only.
export const GET = handle(async (req: NextRequest) => {
  const me = await requireRole("admin");
  return ok(await kycList(readQuery(req, opsKycQuery), me.walletId));
});
