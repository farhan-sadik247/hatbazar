import { getUser } from "@/lib/core/auth";
import { handle, ok } from "@/lib/core/http";
import { requireSession } from "@/lib/core/session";

// GET /api/v1/me — who is signed in. 401 if nobody.
export const GET = handle(async () => {
  const session = await requireSession();
  return ok({ user: await getUser(session.userId) });
});
