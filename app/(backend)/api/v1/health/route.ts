import { connection } from "next/server";
import { db } from "@/backend/lib/core/db";
import { logError } from "@/backend/lib/core/log";

// GET /api/v1/health — is the server up, can it reach Supabase, does the ledger balance?
// No sign-in needed. Never returns secrets or personal data.
export async function GET() {
  await connection(); // always run at request time, never prerendered
  const started = Date.now();
  try {
    const { data, error } = await db().rpc("ledger_totals").single<{
      total_debit: number;
      total_credit: number;
      lines: number;
      accounts: number;
    }>();
    if (error) throw error;
    return Response.json(
      {
        status: "ok",
        time: new Date().toISOString(),
        database: { status: "up", latency_ms: Date.now() - started },
        ledger: {
          total_debit: Number(data.total_debit),
          total_credit: Number(data.total_credit),
          balanced: Number(data.total_debit) === Number(data.total_credit),
          lines: Number(data.lines),
          accounts: Number(data.accounts),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    logError("health check failed", err);
    return Response.json(
      {
        status: "degraded",
        time: new Date().toISOString(),
        database: { status: "down", message: "Cannot reach the database. Check SUPABASE_URL and the secret key in .env.local." },
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
