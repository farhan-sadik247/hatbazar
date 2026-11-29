import { handle, ok } from "@/lib/core/http";
import { listHolds } from "@/lib/core/holds";
import { requireRole } from "@/lib/core/session";

// GET /api/v1/ops/holds — every held payment with its rule and why. Ops desk only.
export const GET = handle(async () => {
  await requireRole("admin");
  return ok(await listHolds());
});
