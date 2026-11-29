import type { NextRequest } from "next/server";
import { listUsers } from "@/lib/core/admin";
import { db } from "@/lib/core/db";
import { handle, ok, readJson } from "@/lib/core/http";
import { adminCreateUserBody } from "@/lib/core/schemas";
import { requireRole } from "@/lib/core/session";
import { createUser } from "@/lib/core/users";

const ROLES = ["customer", "agent", "merchant", "seller", "admin"];

// GET /api/v1/admin/users?role=agent — users with the balance of their main account. Ops desk only.
export const GET = handle(async (req: NextRequest) => {
  await requireRole("admin");
  const role = req.nextUrl.searchParams.get("role") ?? undefined;
  const users = await listUsers(role && ROLES.includes(role) ? role : undefined);
  return ok({ count: users.length, users });
});

// POST /api/v1/admin/users — create an agent, merchant, seller or customer (mock e-KYC). Ops desk only.
export const POST = handle(async (req: Request) => {
  const session = await requireRole("admin");
  const body = await readJson(req, adminCreateUserBody);
  const user = await createUser(db(), body, session.walletId);
  return ok({ user }, 201);
});
