import type { NextRequest } from "next/server";
import { listUsers } from "@/backend/lib/core/admin";
import { db } from "@/backend/lib/core/db";
import { handle, ok, readJson } from "@/backend/lib/core/http";
import { adminCreateUserBody } from "@/backend/lib/core/schemas";
import { requireRole } from "@/backend/lib/core/session";
import { createUser } from "@/backend/lib/core/users";
import { ApiError } from "@/backend/lib/core/errors";
import { isSuperAdmin } from "@/backend/lib/core/super-admin";

const ROLES = ["customer", "agent", "merchant", "seller", "admin"];

// GET /api/v1/admin/users?role=agent — users with the balance of their main account. Ops desk only.
// Super admin rows are only listed for a super admin.
export const GET = handle(async (req: NextRequest) => {
  const session = await requireRole("admin");
  const role = req.nextUrl.searchParams.get("role") ?? undefined;
  const users = await listUsers(role && ROLES.includes(role) ? role : undefined, await isSuperAdmin(db(), session.userId));
  return ok({ count: users.length, users });
});

// POST /api/v1/admin/users — create an agent, merchant, seller or customer (mock e-KYC). Ops desk only.
// Role "admin" (a new ops desk) only for a super admin. Nobody can create a super admin through the API.
export const POST = handle(async (req: Request) => {
  const session = await requireRole("admin");
  const body = await readJson(req, adminCreateUserBody);
  if (body.role === "admin" && !(await isSuperAdmin(db(), session.userId))) {
    throw new ApiError(403, "forbidden", "Only the super admin can open ops desk accounts.", { role: "Only the super admin can open ops desk accounts." });
  }
  const user = await createUser(db(), body, session.walletId);
  return ok({ user }, 201);
});
