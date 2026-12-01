import { handle, ok } from "@/backend/lib/core/http";
import { myBalance } from "@/backend/lib/core/ledger-read";
import { requireSession } from "@/backend/lib/core/session";

// GET /api/v1/balance — your balance, read from the ledger (there is no balance column).
export const GET = handle(async () => {
  return ok(await myBalance(await requireSession()));
});
