import type { NextRequest } from "next/server";
import { ApiError } from "@/backend/lib/core/errors";
import { handle, ok } from "@/backend/lib/core/http";
import { releaseHold } from "@/backend/lib/core/holds";
import { requireRole } from "@/backend/lib/core/session";

// POST /api/v1/ops/holds/:id/release — post the held payment's stored entries. Ops desk only.
export const POST = handle(async (_req: NextRequest, ctx: RouteContext<"/api/v1/ops/holds/[id]/release">) => {
  const me = await requireRole("admin");
  const id = (await ctx.params).id.toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(id)) throw new ApiError(404, "txn_not_found", `No transaction ${id}.`);
  return ok(await releaseHold(id, me.walletId));
});
