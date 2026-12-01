import "server-only";
import { db } from "./db";

const MAIN_ACCOUNT: Record<string, string> = { customer: "W-", agent: "A-", merchant: "MU-", seller: "S-" };

/**
 * Users with the balance of their main ledger account (read from the ledger, never stored).
 * Super admin rows are left out unless the viewer is a super admin (their number is private).
 */
export async function listUsers(role: string | undefined, viewerIsSuper: boolean) {
  let q = db().from("users").select("wallet_id, name, role, city, tier, super_admin, created_at").order("role").order("wallet_id");
  if (role) q = q.eq("role", role);
  if (!viewerIsSuper) q = q.eq("super_admin", false);
  const { data: users, error } = await q;
  if (error) throw new Error(error.message);

  const codes = users.filter((u) => MAIN_ACCOUNT[u.role]).map((u) => MAIN_ACCOUNT[u.role] + u.wallet_id);
  const balances = new Map<string, number>();
  if (codes.length) {
    const { data, error: berr } = await db().from("balances").select("code, balance").in("code", codes);
    if (berr) throw new Error(berr.message);
    for (const b of data) balances.set(b.code, Number(b.balance));
  }
  return users.map((u) => {
    const account = MAIN_ACCOUNT[u.role] ? MAIN_ACCOUNT[u.role] + u.wallet_id : null;
    // The flag itself is only shown to a super admin (everyone else never gets such a row).
    const { super_admin, ...rest } = u;
    return { ...rest, ...(viewerIsSuper ? { super_admin } : {}), account, balance: account ? (balances.get(account) ?? 0) : null };
  });
}

/** Every ledger account with its balance, plus the trial-balance totals. */
export async function listBalances() {
  const [{ data: accounts, error }, { data: totals, error: terr }] = await Promise.all([
    db().from("balances").select("code, name, kind, balance").order("kind").order("code"),
    db().rpc("ledger_totals").single<{ total_debit: number; total_credit: number; lines: number }>(),
  ]);
  if (error) throw new Error(error.message);
  if (terr) throw new Error(terr.message);
  return {
    totals: {
      total_debit: Number(totals.total_debit),
      total_credit: Number(totals.total_credit),
      balanced: Number(totals.total_debit) === Number(totals.total_credit),
      lines: Number(totals.lines),
    },
    accounts: accounts.map((a) => ({ ...a, balance: Number(a.balance) })),
  };
}
