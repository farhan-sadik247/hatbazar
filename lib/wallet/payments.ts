import "server-only";
import { checkPin } from "../core/auth";
import { db } from "../core/db";
import { ApiError } from "../core/errors";
import { describeLedgerError } from "../core/ledger-rules";
import { transfer } from "../core/mock-mfs";
import { recordTransaction, type AuditLine } from "../core/record";
import {
  FEES,
  QUOTE_MAX_PER_WINDOW,
  QUOTE_MAX_PIN_TRIES,
  QUOTE_TTL_SECONDS,
  QUOTE_WINDOW_MINUTES,
  quote,
  type PaymentType,
} from "./fees";
import { ROLES, channelFor, displayName, entriesFor, mainAccount, parseCounterparty, txnFields, type Party } from "./postings";

type SignedIn = { userId: string; walletId: string; role: string };

const PARTY_COLUMNS = "id, wallet_id, role, city, name";

async function party(id: string): Promise<Party> {
  const { data, error } = await db().from("users").select(PARTY_COLUMNS).eq("id", id).single();
  if (error) throw new Error(error.message);
  return data as Party;
}

async function balanceOf(account: string): Promise<number> {
  const { data, error } = await db().from("balances").select("balance").eq("code", account).maybeSingle();
  if (error) throw new Error(error.message);
  return Number(data?.balance ?? 0);
}

/**
 * Step 1 of every payment: who, how much, and the fee. Nothing moves.
 * The quote is stored for QUOTE_TTL_SECONDS and can be confirmed once.
 */
export async function createQuote(
  me: SignedIn,
  body: { type: PaymentType; to: string; amount: number },
  requestedChannel: "app" | "web",
) {
  const roles = ROLES[body.type];
  if (me.role !== roles.payer) {
    throw new ApiError(403, "forbidden", `${FEES[body.type].label} is done from a ${roles.payer} account.`);
  }
  // Each quote looks up a wallet id: cap them so ids cannot be stepped through.
  const since = new Date(Date.now() - QUOTE_WINDOW_MINUTES * 60_000).toISOString();
  const { count, error: cntErr } = await db()
    .from("payment_quotes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", me.userId)
    .gte("created_at", since);
  if (cntErr) throw new Error(cntErr.message);
  if ((count ?? 0) >= QUOTE_MAX_PER_WINDOW) {
    throw new ApiError(429, "too_many_quotes", `Too many payment quotes. Wait ${QUOTE_WINDOW_MINUTES} minutes and try again.`);
  }

  const walletId = parseCounterparty(body.to);
  const hint = `Enter ${roles.noun === "wallet" ? "a" : "the"} ${roles.noun} id, for example ${roles.example}.`;
  if (!walletId) throw new ApiError(422, "validation", "Some fields need fixing.", { to: hint });

  const { data: to, error } = await db().from("users").select(PARTY_COLUMNS).eq("wallet_id", walletId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!to || to.role !== roles.counterparty) {
    throw new ApiError(422, "validation", "Some fields need fixing.", {
      to: `No ${roles.noun} has the id ${walletId}. ${hint}`,
    });
  }
  if (to.id === me.userId) throw new ApiError(422, "validation", "Some fields need fixing.", { to: "You cannot pay yourself." });

  const q = quote(body.type, body.amount);
  const expiresAt = new Date(Date.now() + QUOTE_TTL_SECONDS * 1000);
  const { data: saved, error: qerr } = await db()
    .from("payment_quotes")
    .insert({
      user_id: me.userId,
      type: body.type,
      counterparty_id: to.id,
      amount: q.amount,
      fee: q.fee,
      total: q.total,
      channel: channelFor(body.type, requestedChannel),
      expires_at: expiresAt.toISOString(),
    })
    .select("id")
    .single();
  if (qerr) throw new Error(qerr.message);

  const balance = await balanceOf(mainAccount({ role: me.role, wallet_id: me.walletId }));
  return {
    quote_id: saved.id,
    type: body.type,
    // Masked name only: enough to check the person, not enough to build a directory.
    to: { wallet_id: to.wallet_id, name: displayName(to.name, to.role) },
    amount: q.amount,
    fee: q.fee,
    fee_rule: feeRule(body.type),
    total: q.total,
    balance_before: balance,
    balance_after: balance - q.total,
    enough_balance: balance - q.total >= 0,
    expires_in: QUOTE_TTL_SECONDS,
    next: "POST /api/v1/payments/confirm with this quote_id and your PIN",
  };
}

function feeRule(type: PaymentType): string {
  const f = FEES[type];
  if (f.kind === "flat") return f.value === 0 ? "free" : `Tk ${f.value} flat`;
  return `${f.value}%, minimum Tk ${f.min}`;
}

export type PaymentResult = {
  txn_id: string;
  status: "success" | "failed" | "held";
  type: PaymentType;
  amount: number;
  fee: number;
  total: number;
  to: { wallet_id: string; name: string };
  reason?: string;
  rule?: string;
  balance: number;
};

/** Step 2: the PIN. Uses the quote exactly once; posts through record_transaction(). */
export async function confirmQuote(me: SignedIn, body: { quote_id: string; pin: string }, device: string): Promise<PaymentResult> {
  const { data: q, error } = await db()
    .from("payment_quotes")
    .select("*")
    .eq("id", body.quote_id)
    .eq("user_id", me.userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!q) throw new ApiError(404, "quote_not_found", "No such quote for this account. Get a new one with POST /api/v1/payments/quote.");
  if (q.status === "used") {
    throw new ApiError(409, "quote_used", `This quote was already confirmed${q.txn_id ? ` (transaction ${q.txn_id})` : ""}. Nothing moved twice.`);
  }
  if (q.status === "cancelled") throw new ApiError(409, "quote_cancelled", "This quote was cancelled. Get a new one.");
  if (new Date(q.expires_at).getTime() < Date.now()) {
    throw new ApiError(410, "quote_expired", "This quote has expired. Get a new one to see the current fee.");
  }

  // The PIN, under the same wrong-PIN limits as sign-in.
  try {
    await checkPin(me.walletId, body.pin, device, "payment");
  } catch (err) {
    if (err instanceof ApiError && err.code === "wrong_pin") {
      const tries = q.pin_tries + 1;
      const cancel = tries >= QUOTE_MAX_PIN_TRIES;
      await db().from("payment_quotes").update({ pin_tries: tries, ...(cancel ? { status: "cancelled" } : {}) }).eq("id", q.id);
      throw new ApiError(
        401,
        "wrong_pin",
        cancel
          ? `${QUOTE_MAX_PIN_TRIES} wrong PINs. The payment was cancelled and nothing moved.`
          : `That PIN is not right. ${QUOTE_MAX_PIN_TRIES - tries} ${QUOTE_MAX_PIN_TRIES - tries === 1 ? "try" : "tries"} left.`,
        { pin: "That PIN is not right." },
      );
    }
    throw err;
  }

  // Use the quote exactly once (two confirms racing: only one gets it).
  const { data: claimed, error: cerr } = await db().rpc("claim_quote", { p_quote_id: q.id, p_user_id: me.userId });
  if (cerr) throw new Error(cerr.message);
  if (!claimed || claimed.length === 0) {
    throw new ApiError(409, "quote_used", "This quote was already confirmed or has expired. Nothing moved twice.");
  }

  const type = q.type as PaymentType;
  const [payer, to] = await Promise.all([party(me.userId), party(q.counterparty_id)]);
  const fields = txnFields(type, payer, to, q.channel === "app" ? "app" : "web");
  const base = {
    ...fields,
    txn_type: type,
    from_user: payer.id,
    to_user: to.id,
    amount: q.amount,
    fee: q.fee,
    device,
  };
  const attempt: AuditLine = {
    actor: payer.wallet_id,
    action: `${type}_attempt`,
    detail: `Tk ${q.amount} + fee Tk ${q.fee} to ${to.wallet_id} via ${fields.channel}`,
  };

  // Step 4 adds the fraud rules here (daily_send_limit, velocity, cashout_after_cashin),
  // before the payment service is called.

  const ack = transfer({ amount: q.amount });
  let txnId: string;
  let result: Pick<PaymentResult, "status" | "reason">;
  if (ack.status !== "approved" || ack.amount !== q.amount) {
    const reason = "The payment service did not confirm the amount. Nothing moved.";
    txnId = await recordTransaction(db(), { ...base, status: "failed", reason }, null, [
      attempt,
      { actor: payer.wallet_id, action: `${type}_refused`, detail: "payment service amount mismatch" },
    ]);
    result = { status: "failed", reason };
  } else {
    try {
      txnId = await recordTransaction(
        db(),
        { ...base, status: "success", provider_ref: ack.ref },
        entriesFor(type, payer, to, q.amount, q.fee),
        [attempt, { actor: payer.wallet_id, action: `${type}_posted`, detail: `Tk ${q.amount} + fee Tk ${q.fee}, provider ${ack.ref}` }],
      );
      result = { status: "success" };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes("insufficient:")) throw err;
      const reason = describeLedgerError(message);
      txnId = await recordTransaction(db(), { ...base, status: "failed", reason }, null, [
        attempt,
        { actor: payer.wallet_id, action: `${type}_refused`, detail: reason },
      ]);
      result = { status: "failed", reason };
    }
  }

  await db().from("payment_quotes").update({ txn_id: txnId }).eq("id", q.id);
  return {
    txn_id: txnId,
    ...result,
    type,
    amount: q.amount,
    fee: q.fee,
    total: q.total,
    to: { wallet_id: to.wallet_id, name: displayName(to.name, to.role) },
    balance: await balanceOf(mainAccount(payer)),
  };
}
