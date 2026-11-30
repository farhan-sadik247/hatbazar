import "server-only";
import { db } from "./db";
import { ApiError } from "./errors";

const ROW = `id, product_line, txn_type, amount, fee, channel, city, rule_name, reason, order_id, created_at, pending,
  payer:users!transactions_from_user_fkey(wallet_id, name),
  payee:users!transactions_to_user_fkey(wallet_id, name)`;

/** Every held payment, oldest first, with its rule, the audit line that placed it, and the entries waiting to post. */
export async function listHolds() {
  const { data, error } = await db()
    .from("transactions")
    .select(ROW)
    .eq("status", "held")
    .order("created_at", { ascending: true })
    .returns<
      {
        id: string;
        product_line: string;
        txn_type: string;
        amount: number;
        fee: number;
        channel: string;
        city: string;
        rule_name: string;
        reason: string | null;
        order_id: number | null;
        created_at: string;
        pending: { account: string; debit: number; credit: number }[] | null;
        payer: { wallet_id: string; name: string } | null;
        payee: { wallet_id: string; name: string } | null;
      }[]
    >();
  if (error) throw new Error(error.message);

  const details = new Map<string, string | null>();
  if (data.length) {
    const { data: lines, error: aerr } = await db()
      .from("audit_log")
      .select("txn_id, detail")
      .eq("action", "hold_placed")
      .in(
        "txn_id",
        data.map((t) => t.id),
      );
    if (aerr) throw new Error(aerr.message);
    for (const l of lines) details.set(l.txn_id, l.detail);
  }

  return {
    count: data.length,
    holds: data.map((t) => ({
      txn_id: t.id,
      held_at: t.created_at,
      product_line: t.product_line,
      type: t.txn_type,
      from: t.payer,
      to: t.payee,
      amount: t.amount,
      fee: t.fee,
      channel: t.channel,
      city: t.city,
      rule: t.rule_name,
      order_id: t.order_id,
      why: details.get(t.id) ?? null,
      entries_if_released: t.pending ?? [],
    })),
  };
}

function toApiError(message: string, id: string): never {
  if (message.startsWith("not_found")) throw new ApiError(404, "txn_not_found", `No transaction ${id}.`);
  if (message.startsWith("not_held")) {
    throw new ApiError(409, "not_held", `${id} is no longer held (someone already released or rejected it).`);
  }
  if (message.startsWith("insufficient:")) {
    throw new ApiError(
      409,
      "cannot_release",
      `${id} cannot be released now: a balance would go below zero. It stays held; reject it or try later.`,
    );
  }
  throw new Error(message);
}

/** Release: the stored entries post now (balances checked again); audit hold_released. */
export async function releaseHold(id: string, actor: string) {
  const { error } = await db().rpc("release_hold", { p_txn_id: id, p_actor: actor });
  if (error) toApiError(error.message, id);
  return { txn_id: id, status: "success", decision: "released" };
}

/** Reject: nothing posts; audit hold_rejected. */
export async function rejectHold(id: string, actor: string, note: string | null) {
  const { error } = await db().rpc("reject_hold", { p_txn_id: id, p_actor: actor, p_note: note ?? "" });
  if (error) toApiError(error.message, id);
  return { txn_id: id, status: "failed", decision: "rejected" };
}
