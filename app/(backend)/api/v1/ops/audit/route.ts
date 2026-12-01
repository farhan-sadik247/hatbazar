import type { NextRequest } from "next/server";
import { handle, ok, readQuery } from "@/backend/lib/core/http";
import { searchAudit } from "@/backend/lib/core/ops";
import { opsAuditQuery } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";

// GET /api/v1/ops/audit?actor=01711000001&action=hold_placed&txn_id=…&q=velocity&from=…&to=…
// Search the append-only audit log, newest first. Ops desk only.
export const GET = handle(async (req: NextRequest) => {
  await requireRole("admin");
  return ok(await searchAudit(readQuery(req, opsAuditQuery)));
});
