import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/backend/lib/core/http";
import { trialBalance } from "@/backend/lib/core/ops";
import { opsTrialBalanceQuery } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";

// GET /api/v1/ops/trial-balance?all=1 — debit and credit columns per account, by kind, and the totals. Ops desk only.
export const GET = handle(async (req: NextRequest) => {
  await requireRole("admin");
  const { all } = readQuery(req, opsTrialBalanceQuery);
  return ok(await trialBalance(all === "1"));
});
