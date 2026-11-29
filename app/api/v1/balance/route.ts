import { handle, ok } from "@/lib/core/http";
import { myBalance } from "@/lib/core/ledger-read";
import { requireSession } from "@/lib/core/session";

// GET /api/v1/balance — your balance, read from the ledger (there is no balance column).
export const GET = handle(async () => {
  return ok(await myBalance(await requireSession()));
});
