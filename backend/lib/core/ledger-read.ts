import "server-only";
import { db } from "./db";
import { ApiError } from "./errors";

type SignedIn = { userId: string; walletId: string; role: string };

const PREFIX: Record<string, string[]> = {
  customer: ["W-"],
  agent: ["A-"],
  merchant: ["MU-", "MS-"],
  seller: ["S-"],
};

function accountsOf(me: SignedIn): string[] {
  const prefixes = PREFIX[me.role];
  if (!prefixes) throw new ApiError(403, "no_wallet", "The ops desk has no wallet. Use GET /api/v1/admin/balances.");
  return prefixes.map((p) => p + me.walletId);
}

/** Balance(s) of the signed-in user's own account(s), read from the ledger. */
export async function myBalance(me: SignedIn) {
  const codes = accountsOf(me);
  const { data, error } = await db().from("balances").select("code, name, balance").in("code", codes);
  if (error) throw new Error(error.message);
  const byCode = new Map(data.map((a) => [a.code, Number(a.balance)]));
  return {
    wallet_id: me.walletId,
    role: me.role,
    accounts: codes.map((code) => ({ code, balance: byCode.get(code) ?? 0 })),
    balance: byCode.get(codes[0]) ?? 0,
    source: "ledger_entries: SUM(credit) - SUM(debit)",
  };
}

const ROW = `id, product_line, txn_type, amount, fee, status, rule_name, reason, channel, city, created_at,
  from_user, to_user,
  payer:users!transactions_from_user_fkey(wallet_id, name),
  payee:users!transactions_to_user_fkey(wallet_id, name)`;

type Row = {
  id: string;
  txn_type: string;
  amount: number;
  fee: number;
  status: string;
  rule_name: string | null;
  reason: string | null;
  channel: string;
  city: string;
  created_at: string;
  from_user: string | null;
  to_user: string | null;
  payer: { wallet_id: string; name: string } | null;
  payee: { wallet_id: string; name: string } | null;
};

/** The signed-in user's transactions, newest first, each with its effect on their own balance. */
export async function myHistory(me: SignedIn, limit: number) {
  const codes = accountsOf(me);
  const { data, error } = await db()
    .from("transactions")
    .select(ROW)
    .or(`from_user.eq.${me.userId},to_user.eq.${me.userId}`)
    .neq("txn_type", "float_issue")
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<Row[]>();
  if (error) throw new Error(error.message);

  // Effect on my balance = credits - debits on my own accounts for that transaction.
  const effect = new Map<string, number>();
  if (data.length) {
    const { data: lines, error: lerr } = await db()
      .from("ledger_entries")
      .select("txn_id, debit, credit")
      .in("account", codes)
      .in(
        "txn_id",
        data.map((t) => t.id),
      );
    if (lerr) throw new Error(lerr.message);
    for (const l of lines) effect.set(l.txn_id, (effect.get(l.txn_id) ?? 0) + l.credit - l.debit);
  }

  return {
    count: data.length,
    rows: data.map((t) => {
      const out = t.from_user === me.userId;
      const other = out ? t.payee : t.payer;
      return {
        txn_id: t.id,
        type: t.txn_type,
        direction: out ? "out" : "in",
        counterparty: other ? { wallet_id: other.wallet_id, name: other.name } : null,
        amount: t.amount,
        fee: t.fee,
        effect_on_balance: effect.get(t.id) ?? 0,
        status: t.status,
        rule: t.rule_name,
        reason: t.reason,
        channel: t.channel,
        occurred_at: t.created_at,
      };
    }),
  };
}

/** One transaction with its ledger lines and audit trail. Only its two parties and the ops desk may see it. */
export async function transactionDetail(me: SignedIn, id: string) {
  const { data: t, error } = await db().from("transactions").select(`${ROW}, merchant_code, provider_ref, order_id`).eq("id", id).maybeSingle<
    Row & { merchant_code: string | null; provider_ref: string | null; order_id: number | null }
  >();
  if (error) throw new Error(error.message);
  const allowed = t && (me.role === "admin" || t.from_user === me.userId || t.to_user === me.userId);
  // Same answer for "does not exist" and "not yours", so ids cannot be probed.
  if (!t || !allowed) throw new ApiError(404, "txn_not_found", `No transaction ${id} for this account.`);

  const [{ data: lines, error: lerr }, { data: auditLines, error: aerr }] = await Promise.all([
    db()
      .from("ledger_entries")
      .select("account, debit, credit, accounts(name)")
      .eq("txn_id", id)
      .order("id")
      .returns<{ account: string; debit: number; credit: number; accounts: { name: string } | null }[]>(),
    db().from("audit_log").select("at, actor, action, rule, detail").eq("txn_id", id).order("id"),
  ]);
  if (lerr) throw new Error(lerr.message);
  if (aerr) throw new Error(aerr.message);

  const debit = lines.reduce((s, l) => s + l.debit, 0);
  const credit = lines.reduce((s, l) => s + l.credit, 0);
  return {
    transaction: {
      txn_id: t.id,
      type: t.txn_type,
      status: t.status,
      amount: t.amount,
      fee: t.fee,
      from: t.payer,
      to: t.payee,
      channel: t.channel,
      city: t.city,
      rule: t.rule_name,
      reason: t.reason,
      merchant_code: t.merchant_code,
      provider_ref: t.provider_ref,
      occurred_at: t.created_at,
    },
    ledger: {
      lines: lines.map((l) => ({ account: l.account, name: l.accounts?.name ?? l.account, debit: l.debit, credit: l.credit })),
      total_debit: debit,
      total_credit: credit,
      balanced: debit === credit,
      note: lines.length ? "Debits equal credits." : t.status === "held" ? "Held: nothing posted yet." : "Refused: nothing posted.",
    },
    audit: auditLines,
  };
}
