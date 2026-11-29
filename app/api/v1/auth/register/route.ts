import { register } from "@/lib/core/auth";
import { handle, ok, readJson } from "@/lib/core/http";
import { registerBody } from "@/lib/core/schemas";

// POST /api/v1/auth/register — open a customer wallet with mock e-KYC.
export const POST = handle(async (req: Request) => {
  const body = await readJson(req, registerBody);
  const user = await register(body);
  return ok({ user, next: "POST /api/v1/auth/login" }, 201);
});
