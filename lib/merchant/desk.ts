// The merchant desk: today's takings, settle now (with the fee shown first), the QR. Server only.
import "server-only";
import { checkPin } from "../core/auth";
import { db } from "../core/db";
import { ApiError } from "../core/errors";
import { displayName } from "../wallet/postings";
import { settlementQuote } from "./fees";
import { qrPayload, qrSvg } from "./qr";
import { SettleChanged, settleMerchant } from "./settlement";

type Me = { userId: string; walletId: string; role: string };

/** Start of today in Bangladesh time (UTC+6), as an ISO instant. */
export function dhakaTodayStart(now = new Date()): string {
  const d = new Date(now.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
  return new Date(`${d}T00:00:00+06:00`).toISOString();
}

async function balancesOf(walletId: string) {
  const { data, error } = await db().from("balances").select("code, balance").in("code", [`MU-${walletId}`, `MS-${walletId}`]);
  if (error) throw new Error(error.message);
  const by = new Map(data.map((b) => [b.code, Number(b.balance)]));
  return { unsettled: by.get(`MU-${walletId}`) ?? 0, settled: by.get(`MS-${walletId}`) ?? 0 };
}

type PayRow = {
  id: string;
  amount: number;
  status: string;
  rule_name: string | null;
  channel: string;
  created_at: string;
  payer: { name: string; role: string } | null;
};

/**
 * Today's takings for the signed-in shop: count and total of today's successful payments,
 * the unsettled and settled balances (from the ledger), and the latest payments with the
 * customer's name shortened ("Tanvir H."). Held payments are listed but not counted: they
 * have not reached the takings.
 */
export async function merchantToday(me: Me, limit = 20) {
  const since = dhakaTodayStart();
  const [{ data: today, error: terr }, { data: recent, error: rerr }, balances, { data: lastSettle, error: serr }] = await Promise.all([
    db()
      .from("transactions")
      .select("amount, status")
      .eq("to_user", me.userId)
      .eq("txn_type", "merchant_pay")
      .gte("created_at", since),
    db()
      .from("transactions")
      .select("id, amount, status, rule_name, channel, created_at, payer:users!transactions_from_user_fkey(name, role)")
      .eq("to_user", me.userId)
      .eq("txn_type", "merchant_pay")
      .order("created_at", { ascending: false })
      .limit(limit)
      .returns<PayRow[]>(),
    balancesOf(me.walletId),
    db()
      .from("transactions")
      .select("id, amount, fee, created_at")
      .eq("from_user", me.userId)
      .eq("txn_type", "settlement")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (terr) throw new Error(terr.message);
  if (rerr) throw new Error(rerr.message);
  if (serr) throw new Error(serr.message);

  const ok = today.filter((t) => t.status === "success");
  return {
    merchant_code: `M-${me.walletId}`,
    today: {
      since,
      payments: ok.length,
      takings: ok.reduce((s, t) => s + t.amount, 0),
      held: today.filter((t) => t.status === "held").length,
    },
    balances: { ...balances, source: "ledger_entries: MU- (unsettled) and MS- (settled)" },
    last_settlement: lastSettle
      ? { txn_id: lastSettle.id, amount: lastSettle.amount, fee: lastSettle.fee, at: lastSettle.created_at }
      : null,
    recent: recent.map((t) => ({
      txn_id: t.id,
      amount: t.amount,
      status: t.status,
      rule: t.rule_name,
      from: t.payer ? displayName(t.payer.name, t.payer.role) : null,
      channel: t.channel,
      occurred_at: t.created_at,
    })),
  };
}

/** The shop's QR: its code, trading name, the link inside the QR, and the SVG. */
export async function merchantQr(me: Me, origin: string, amount?: number) {
  const { data, error } = await db().from("users").select("name").eq("id", me.userId).single();
  if (error) throw new Error(error.message);
  const payload = qrPayload(origin, me.walletId, amount);
  return {
    merchant_code: `M-${me.walletId}`,
    name: data.name,
    amount: amount ?? null,
    note: "No fee to the customer.",
    payload,
    svg: await qrSvg(payload),
  };
}

/** Step 1 of Settle now: what would move, and the fee, before the PIN. */
export async function settlePreview(me: Me) {
  const { unsettled, settled } = await balancesOf(me.walletId);
  if (unsettled <= 0) {
    return { merchant_code: `M-${me.walletId}`, can_settle: false, message: "No unsettled takings.", settled };
  }
  return { merchant_code: `M-${me.walletId}`, can_settle: true, ...settlementQuote(unsettled), settled };
}

/** Step 2: the PIN, and the amount the merchant saw. Settles exactly that amount. */
export async function settleNow(me: Me, body: { amount: number; pin: string }, device: string, channel: "app" | "web") {
  await checkPin(me.walletId, body.pin, device, "payment");
  try {
    const r = await settleMerchant(db(), me.walletId, { amount: body.amount, actor: me.walletId, channel });
    if (r.status === "nothing") throw new ApiError(422, "nothing_to_settle", "No unsettled takings. Nothing was moved.");
    const after = await balancesOf(me.walletId);
    return { ...r, merchant_code: `M-${me.walletId}`, balances: after };
  } catch (err) {
    if (err instanceof SettleChanged) {
      throw new ApiError(
        409,
        "settle_changed",
        `Only Tk ${err.unsettled} is unsettled now (it was settled in the meantime). Open Settle now again to see the new amount.`,
      );
    }
    throw err;
  }
}
