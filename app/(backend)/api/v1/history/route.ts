import type { NextRequest } from "next/server";
import { handle, ok } from "@/backend/lib/core/http";
import { myHistory } from "@/backend/lib/core/ledger-read";
import { requireSession } from "@/backend/lib/core/session";

// GET /api/v1/history?limit=50 — your transactions, newest first, including refused and held ones.
export const GET = handle(async (req: NextRequest) => {
  const me = await requireSession();
  const raw = Number(req.nextUrl.searchParams.get("limit") ?? 50);
  const limit = Number.isInteger(raw) ? Math.min(Math.max(raw, 1), 200) : 50;
  return ok(await myHistory(me, limit));
});
