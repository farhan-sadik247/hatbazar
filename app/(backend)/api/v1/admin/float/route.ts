import { db } from "@/backend/lib/core/db";
import { handle, ok, readJson } from "@/backend/lib/core/http";
import { issueFloatBody } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { issueFloat } from "@/backend/lib/core/users";

// POST /api/v1/admin/float — issue test e-money float to an agent. Ops desk only.
export const POST = handle(async (req: Request) => {
  const session = await requireRole("admin");
  const { agent_wallet_id, amount } = await readJson(req, issueFloatBody);
  const result = await issueFloat(db(), agent_wallet_id, amount, session.walletId);
  return ok(result, 201);
});
