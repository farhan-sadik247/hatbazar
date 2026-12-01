import { handle, ok } from "@/backend/lib/core/http";
import { listHolds } from "@/backend/lib/core/holds";
import { requireRole } from "@/backend/lib/core/session";

// GET /api/v1/ops/holds — every held payment with its rule and why. Ops desk only.
export const GET = handle(async () => {
  await requireRole("admin");
  return ok(await listHolds());
});
