import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/backend/lib/core/errors";
import { handle, ok, readJson } from "@/backend/lib/core/http";
import { rejectHold } from "@/backend/lib/core/holds";
import { requireRole } from "@/backend/lib/core/session";

const body = z.object({ note: z.string().trim().max(200, "Keep the note under 200 characters.").optional() });

// POST /api/v1/ops/holds/:id/reject — refuse the held payment; nothing posts. Ops desk only.
// Optional JSON body: { "note": "why" } (written to the audit line; never a PIN, NID or card number).
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/v1/ops/holds/[id]/reject">) => {
  const me = await requireRole("admin");
  const id = (await ctx.params).id.toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(id)) throw new ApiError(404, "txn_not_found", `No transaction ${id}.`);
  const hasBody = Number(req.headers.get("content-length") ?? 0) > 0;
  const { note } = hasBody ? await readJson(req, body) : { note: undefined };
  return ok(await rejectHold(id, me.walletId, note ?? null));
});
