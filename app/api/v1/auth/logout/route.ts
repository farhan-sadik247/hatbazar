import { logout } from "@/lib/core/auth";
import { handle, ok } from "@/lib/core/http";
import { getSession } from "@/lib/core/session";

// POST /api/v1/auth/logout — ends the session. Safe to call when signed out.
export const POST = handle(async () => {
  await logout(await getSession());
  return ok({ status: "signed_out" });
});
