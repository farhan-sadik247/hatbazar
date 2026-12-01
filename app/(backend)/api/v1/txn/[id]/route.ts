import type { NextRequest } from "next/server";
import { handle, ok } from "@/backend/lib/core/http";
import { ApiError } from "@/backend/lib/core/errors";
import { transactionDetail } from "@/backend/lib/core/ledger-read";
import { requireSession } from "@/backend/lib/core/session";

// GET /api/v1/txn/:id — one transaction, its ledger lines (debits = credits) and its audit trail.
// Only the two parties and the ops desk can see it.
export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/txn/[id]">) => {
  const me = await requireSession();
  const id = (await ctx.params).id.toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(id)) throw new ApiError(404, "txn_not_found", `No transaction ${id} for this account.`);
  return ok(await transactionDetail(me, id));
});
