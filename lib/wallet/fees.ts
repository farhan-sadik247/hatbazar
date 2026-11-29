// Group 1 fees, in ONE place. The quote, the confirm step and (later) the fees page all read this.
// Values are the PROPOSED defaults from docs/PLAN.md decision D1. The product lead confirms them.

export type PaymentType = "send" | "cash_out" | "merchant_pay" | "cash_in";

type Fee = { kind: "flat"; value: number } | { kind: "percent"; value: number; min: number };

export const FEES: Record<PaymentType, Fee & { label: string; paidBy: string }> = {
  send: { label: "Send money", kind: "flat", value: 5, paidBy: "sender" },
  cash_out: { label: "Cash-out at an agent", kind: "percent", value: 1, min: 10, paidBy: "customer" },
  merchant_pay: { label: "Pay a shop", kind: "flat", value: 0, paidBy: "nobody" },
  cash_in: { label: "Cash-in at an agent", kind: "flat", value: 0, paidBy: "nobody" },
};

/** Quote time-to-live: the customer has this long to enter the PIN after seeing the fee. */
export const QUOTE_TTL_SECONDS = 300;

/** Wrong PINs allowed on one quote before it is cancelled. */
export const QUOTE_MAX_PIN_TRIES = 3;

/**
 * Wallet-id lookups (quote requests) one account may make in a window, counting every
 * attempt whether the id exists or not, so numbers cannot be stepped through to collect
 * who has a wallet. Enforced atomically by lookup_gate() in the database.
 */
export const QUOTE_MAX_PER_WINDOW = 30;
export const QUOTE_WINDOW_MINUTES = 10;

export function feeFor(type: PaymentType, amount: number): number {
  const f = FEES[type];
  if (f.kind === "flat") return f.value;
  return Math.max(Math.round((amount * f.value) / 100), f.min);
}

/** What the confirm screen shows. Cash-in: the customer receives the amount; the agent pays it. */
export function quote(type: PaymentType, amount: number) {
  const fee = feeFor(type, amount);
  return { amount, fee, total: amount + fee };
}

export function feeText(type: PaymentType): string {
  const f = FEES[type];
  if (f.kind === "flat") return f.value === 0 ? "Free" : `Tk ${f.value} flat`;
  return `${f.value}% (minimum Tk ${f.min})`;
}

/**
 * Group 1's public fee sheet for GET /api/v1/fees: the same numbers the quote uses.
 * Limits and rules come from ./rules so there is one source for each value.
 */
export function walletFeeSheet(limits: object, rules: readonly object[]) {
  return {
    group: 1,
    name: "Hatbazar Wallet",
    fees: (Object.keys(FEES) as PaymentType[]).map((type) => {
      const f = FEES[type];
      return {
        type,
        label: f.label,
        fee: feeText(type),
        kind: f.kind,
        value: f.value,
        ...(f.kind === "percent" ? { min: f.min } : {}),
        paid_by: f.paidBy,
      };
    }),
    limits,
    rules,
    quote: { valid_for_seconds: QUOTE_TTL_SECONDS, wrong_pins_before_cancel: QUOTE_MAX_PIN_TRIES },
  };
}
