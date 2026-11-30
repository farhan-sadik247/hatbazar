import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/lib/core/http";
import { listTransactions } from "@/lib/core/ops";
import { opsTransactionsQuery } from "@/lib/core/schemas";
import { requireRole } from "@/lib/core/session";

// GET /api/v1/ops/transactions?status=held&city=Dhaka&from=2026-11-20&to=2026-11-29&limit=50&offset=0
// Every transaction on the site, newest first, with both parties. Ops desk only.
export const GET = handle(async (req: NextRequest) => {
  await requireRole("admin");
  return ok(await listTransactions(readQuery(req, opsTransactionsQuery)));
});
