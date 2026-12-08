// Pure helpers for <PaymentFlow>: words per payment type, cleaning what the person typed, and
// deciding where each answer of POST /api/v1/payments/confirm leads. Nothing here computes a
// fee, total or balance (AGENTS.md rule 1); those come from the server's quote.

import type { ApiFailure } from "@/frontend/lib/api";
import { tk } from "@/frontend/lib/format";

export type PaymentType = "send" | "cash_out" | "merchant_pay" | "cash_in";

/** The body of POST /api/v1/payments/quote (201). Every figure on the fee screen is read from it. */
export type Quote = {
  quote_id: string;
  type: PaymentType;
  to: { wallet_id: string; name: string };
  amount: number;
  fee: number;
  fee_rule: string;
  total: number;
  balance_before: number;
  balance_after: number;
  enough_balance: boolean;
  expires_in: number;
};

type Copy = {
  title: string;
  kicker: string;
  /** Label of the "to" input. */
  toLabel: string;
  toHint: string;
  toPlaceholder: string;
  /** Empty-field message under the "to" input. */
  toMissing: string;
  /** Who the person is paying, on the fee and PIN screens. */
  toRole: string;
  /** Verb of the action button: "Send" → "Send Tk 505". */
  verb: string;
  /** Whose balance the fee screen shows (before → after). */
  balanceLabel: string;
  /** Said when the quote says the balance is too low. */
  lowBalance: (before: number, total: number) => string;
};

export const PAYMENT_COPY: Record<PaymentType, Copy> = {
  send: {
    title: "Send money",
    kicker: "HatPay",
    toLabel: "Receiver's wallet number",
    toHint: "11 digits, like 01711000002",
    toPlaceholder: "01711000002",
    toMissing: "Enter the receiver's wallet number.",
    toRole: "To",
    verb: "Send",
    balanceLabel: "Your balance",
    lowBalance: (before, total) => `Not enough balance. Your wallet has ${tk(before)} and this needs ${tk(total)}.`,
  },
  cash_out: {
    title: "Cash-out",
    kicker: "HatPay",
    toLabel: "Agent code",
    toHint: "The code at the agent's desk, like A-01811000001",
    toPlaceholder: "A-01811000001",
    toMissing: "Enter the agent's code.",
    toRole: "Agent",
    verb: "Cash out",
    balanceLabel: "Your balance",
    lowBalance: (before, total) => `Not enough balance. Your wallet has ${tk(before)} and this needs ${tk(total)}.`,
  },
  merchant_pay: {
    title: "Pay a shop",
    kicker: "HatPay QR",
    toLabel: "Shop code",
    toHint: "On the shop's QR card, like M-01911000001",
    toPlaceholder: "M-01911000001",
    toMissing: "Enter the shop's code.",
    toRole: "Shop",
    verb: "Pay",
    balanceLabel: "Your balance",
    lowBalance: (before, total) => `Not enough balance. Your wallet has ${tk(before)} and this needs ${tk(total)}.`,
  },
  cash_in: {
    title: "Cash-in",
    kicker: "HatPay · agent desk",
    toLabel: "Customer's wallet number",
    toHint: "11 digits, like 01711000001",
    toPlaceholder: "01711000001",
    toMissing: "Enter the customer's wallet number.",
    toRole: "Customer",
    verb: "Cash in",
    balanceLabel: "Your float",
    lowBalance: (before, total) => `Not enough float. Your float is ${tk(before)} and this cash-in needs ${tk(total)}. Only the ops desk can add float.`,
  },
};

/** The action button on the fee screen: "Send Tk 505", "Pay Tk 120". The total is the server's. */
export function actionLabel(type: PaymentType, total: number): string {
  return `${PAYMENT_COPY[type].verb} ${tk(total)}`;
}

/**
 * What the person typed in the "to" box, tidied for the server: spaces dropped ("017 1100 0002"),
 * codes in capitals ("m-01911000001" → "M-01911000001"). The server still decides if it is real.
 */
export function cleanTo(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** `m:ss` for the quote countdown. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A wrong PIN cancels the quote after this many tries (docs/API.md, `quote.wrong_pins_before_cancel`). */
export const WRONG_PINS_BEFORE_CANCEL = 3;

export type ConfirmOutcome =
  /** Posted, held or refused-and-recorded: the result page tells which. */
  | { kind: "result"; txnId: string }
  /** 401 wrong_pin: stay on the PIN screen. */
  | { kind: "wrong_pin" }
  /** The quote can no longer be used: back to Details. `used` means it may already have been paid. */
  | { kind: "start_again"; used: boolean }
  /** 429: too many tries. */
  | { kind: "too_many" }
  /** Anything else: show the message where the person is. */
  | { kind: "error" };

/** Maps a failed confirm call to what the screen does next (brief, Part C3, step 3). */
export function outcomeFor(f: ApiFailure): ConfirmOutcome {
  // A payment refused but recorded (not enough balance, daily/monthly limit) answers 422 with its
  // own txn_id: the result page explains it.
  const body = f.body as { txn_id?: unknown } | null;
  if (f.status === 422 && body && typeof body.txn_id === "string" && body.txn_id) return { kind: "result", txnId: body.txn_id };

  if (f.status === 401 && f.code === "wrong_pin") return { kind: "wrong_pin" };
  if (f.status === 429) return { kind: "too_many" };
  if (f.code === "quote_used") return { kind: "start_again", used: true };
  if (f.code === "quote_cancelled" || f.code === "quote_expired" || f.code === "quote_not_found") return { kind: "start_again", used: false };
  return { kind: "error" };
}

/**
 * A shop's QR link is `/pay?to=M-…&amount=120`. Read what is safe to prefill: a code of letters,
 * digits and a dash, and whole taka. Anything else is ignored (the person can still type it).
 */
export function readQrLink(to: string | null | undefined, amount: string | null | undefined): { to: string; amount: string } {
  const code = cleanTo(to ?? "");
  return {
    to: /^[A-Z0-9-]{1,30}$/.test(code) ? code : "",
    amount: /^\d{1,7}$/.test((amount ?? "").trim()) ? (amount ?? "").trim() : "",
  };
}
