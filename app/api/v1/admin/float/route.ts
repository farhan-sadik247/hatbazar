import { db } from "@/lib/core/db";
import { handle, ok, readJson } from "@/lib/core/http";
import { issueFloatBody } from "@/lib/core/schemas";
import { requireRole } from "@/lib/core/session";
import { issueFloat } from "@/lib/core/users";

// POST /api/v1/admin/float — issue test e-money float to an agent. Ops desk only.
export const POST = handle(async (req: Request) => {
  const session = await requireRole("admin");
  const { agent_wallet_id, amount } = await readJson(req, issueFloatBody);
  const result = await issueFloat(db(), agent_wallet_id, amount, session.walletId);
  return ok(result, 201);
});
