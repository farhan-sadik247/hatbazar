// Ops desk reads: every transaction, the audit log, the KYC list and the trial balance.
// Admin only (the routes call requireRole("admin")). Read-only, except the audit line that
// records who opened the KYC list.
import "server-only";
import { audit } from "./audit";
import { db } from "./db";
import type { OpsAuditQuery, OpsKycQuery, OpsTransactionsQuery } from "./schemas";

/** Start of a Bangladesh calendar day (UTC+6, no daylight saving) as an ISO instant. */
export function dhakaDayStart(day: string): string {
  return new Date(`${day}T00:00:00+06:00`).toISOString();
}
/** Start of the day after `day`, so `to` is inclusive: created_at < next day. */
export function dhakaNextDayStart(day: string): string {
  return new Date(new Date(`${day}T00:00:00+06:00`).getTime() + 86_400_000).toISOString();
}
/** Escapes % _ \ so a search box matches them literally in ILIKE. */
export function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (c) => "\\" + c);
}

// ---------- Transactions ----------

const TXN_ROW = `id, product_line, txn_type, amount, fee, delivery, status, rule_name, reason, channel, method, city,
  merchant_code, order_id, created_at, updated_at,
  payer:users!transactions_from_user_fkey(wallet_id, name, role),
  payee:users!transactions_to_user_fkey(wallet_id, name, role)`;

type Party = { wallet_id: string; name: string; role: string } | null;
type TxnRow = {
  id: string;
  product_line: string;
  txn_type: string;
  amount: number;
  fee: number;
  delivery: number;
  status: string;
  rule_name: string | null;
  reason: string | null;
  channel: string;
  method: string;
  city: string;
  merchant_code: string | null;
  order_id: number | null;
  created_at: string;
  updated_at: string | null;
  payer: Party;
  payee: Party;
};

/** Every transaction on the site (newest first) with filters, for the ops desk. */
export async function listTransactions(f: OpsTransactionsQuery) {
  let userId: string | null = null;
  if (f.wallet) {
    const { data, error } = await db().from("users").select("id").eq("wallet_id", f.wallet).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { total: 0, limit: f.limit, offset: f.offset, rows: [] };
    userId = data.id;
  }

  let q = db().from("transactions").select(TXN_ROW, { count: "exact" });
  if (f.status) q = q.eq("status", f.status);
  if (f.product_line) q = q.eq("product_line", f.product_line);
  if (f.txn_type) q = q.eq("txn_type", f.txn_type);
  if (f.rule) q = q.eq("rule_name", f.rule);
  if (f.city) q = q.eq("city", f.city);
  if (f.channel) q = q.eq("channel", f.channel);
  if (f.method) q = q.eq("method", f.method);
  if (userId) q = q.or(`from_user.eq.${userId},to_user.eq.${userId}`); // a uuid from our own table
  if (f.from) q = q.gte("created_at", dhakaDayStart(f.from));
  if (f.to) q = q.lt("created_at", dhakaNextDayStart(f.to));

  const { data, error, count } = await q
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(f.offset, f.offset + f.limit - 1)
    .returns<TxnRow[]>();
  if (error) throw new Error(error.message);

  return {
    total: count ?? 0,
    limit: f.limit,
    offset: f.offset,
    rows: data.map((t) => ({
      txn_id: t.id,
      occurred_at: t.created_at,
      product_line: t.product_line,
      type: t.txn_type,
      from: t.payer,
      to: t.payee,
      amount: t.amount,
      fee: t.fee,
      delivery: t.delivery,
      status: t.status,
      rule: t.rule_name,
      reason: t.reason,
      channel: t.channel,
      method: t.method,
      city: t.city,
      merchant_code: t.merchant_code,
      order_id: t.order_id,
      reviewed_at: t.updated_at, // set when a hold was released or rejected
    })),
  };
}

// ---------- Audit log ----------

/** Audit log search (newest first). The log is append-only; this only reads it. */
export async function searchAudit(f: OpsAuditQuery) {
  let q = db().from("audit_log").select("id, at, actor, action, txn_id, order_id, rule, detail", { count: "exact" });
  if (f.actor) q = q.eq("actor", f.actor);
  if (f.action) q = q.eq("action", f.action);
  if (f.txn_id) q = q.eq("txn_id", f.txn_id);
  if (f.order_id) q = q.eq("order_id", f.order_id);
  if (f.rule) q = q.eq("rule", f.rule);
  if (f.q) q = q.ilike("detail", `%${likeEscape(f.q)}%`);
  if (f.from) q = q.gte("at", dhakaDayStart(f.from));
  if (f.to) q = q.lt("at", dhakaNextDayStart(f.to));

  const { data, error, count } = await q.order("id", { ascending: false }).range(f.offset, f.offset + f.limit - 1);
  if (error) throw new Error(error.message);
  return { total: count ?? 0, limit: f.limit, offset: f.offset, rows: data };
}

// ---------- KYC ----------

type KycCheck = { user_id: string; match_result: string; sanction_clear: boolean; checked_at: string };

/**
 * The KYC screen: each user with their e-KYC result from the vault (match or partial, sanction
 * clear, when). Never the NID or its fingerprint; only the masked id stored on the user.
 * Opening it writes a `kyc_viewed` audit line, because it is the one screen that reads the vault.
 */
export async function kycList(f: OpsKycQuery, actor: string, viewerIsSuper: boolean) {
  let uq = db().from("users").select("id, wallet_id, name, role, city, tier, masked_id, created_at").order("role").order("wallet_id");
  // The super admin's number is private: only a super admin sees super admin rows.
  if (!viewerIsSuper) uq = uq.eq("super_admin", false);
  if (f.role) uq = uq.eq("role", f.role);
  if (f.tier) uq = uq.eq("tier", f.tier);
  if (f.wallet) uq = uq.eq("wallet_id", f.wallet);
  const [{ data: users, error: uerr }, { data: checks, error: kerr }] = await Promise.all([
    uq,
    db().rpc("kyc_list"),
  ]);
  if (uerr) throw new Error(uerr.message);
  if (kerr) throw new Error(kerr.message);

  const byUser = new Map(((checks ?? []) as KycCheck[]).map((k) => [k.user_id, k]));
  const all = users.map((u) => {
    const k = byUser.get(u.id);
    return {
      wallet_id: u.wallet_id,
      name: u.name,
      role: u.role,
      city: u.city,
      tier: u.tier,
      masked_id: u.masked_id,
      opened_at: u.created_at,
      match_result: k?.match_result ?? "missing",
      sanction_clear: k?.sanction_clear ?? null,
      checked_at: k?.checked_at ?? null,
    };
  });
  const rows = f.match ? all.filter((r) => r.match_result === f.match) : all;
  const summary = { match: 0, partial: 0, missing: 0 } as Record<string, number>;
  for (const r of all) summary[r.match_result] = (summary[r.match_result] ?? 0) + 1;

  const filters = Object.entries(f).map(([k, v]) => `${k}=${v}`).join(" ");
  await audit(actor, "kyc_viewed", { detail: `${rows.length} rows${filters ? ` (${filters})` : ""}` });
  return { count: rows.length, summary, rows };
}

// ---------- Trial balance ----------

type BalanceRow = { code: string; name: string; kind: string; balance: number | string };

/**
 * The trial balance. Each account's balance (credits minus debits) goes in the credit column
 * when positive and the debit column when negative; the two columns must total the same.
 * Also the raw ledger totals (every debit line and every credit line). Zero accounts are left
 * out unless `all` is set.
 */
export async function trialBalance(all: boolean) {
  const accounts: BalanceRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from("balances")
      .select("code, name, kind, balance")
      .order("kind")
      .order("code")
      .range(from, from + 999)
      .returns<BalanceRow[]>();
    if (error) throw new Error(error.message);
    accounts.push(...data);
    if (data.length < 1000) break;
  }
  const { data: totals, error: terr } = await db()
    .rpc("ledger_totals")
    .single<{ total_debit: number; total_credit: number; lines: number; accounts: number }>();
  if (terr) throw new Error(terr.message);

  const rows = accounts.map((a) => {
    const b = Number(a.balance);
    return { code: a.code, name: a.name, kind: a.kind, debit: b < 0 ? -b : 0, credit: b > 0 ? b : 0 };
  });
  const byKind = new Map<string, { kind: string; accounts: number; debit: number; credit: number }>();
  for (const r of rows) {
    const k = byKind.get(r.kind) ?? { kind: r.kind, accounts: 0, debit: 0, credit: 0 };
    k.accounts++;
    k.debit += r.debit;
    k.credit += r.credit;
    byKind.set(r.kind, k);
  }
  const debit = rows.reduce((s, r) => s + r.debit, 0);
  const credit = rows.reduce((s, r) => s + r.credit, 0);
  return {
    balanced: debit === credit && Number(totals.total_debit) === Number(totals.total_credit),
    totals: { debit, credit },
    ledger: {
      total_debit: Number(totals.total_debit),
      total_credit: Number(totals.total_credit),
      lines: Number(totals.lines),
    },
    by_kind: [...byKind.values()],
    accounts: all ? rows : rows.filter((r) => r.debit || r.credit),
  };
}
