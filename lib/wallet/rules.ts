// Group 1 fraud-rule thresholds, in ONE place. The database function wallet_payment() applies them
// (g1_wallet_rules.sql); this file only supplies the numbers. Daily Tk 25,000 and monthly Tk 3,00,000 send limits set by the PM;
// other thresholds are PROPOSED values (docs/PLAN.md D2 and D6). amount_spike: g1_amount_spike.sql.

export const WALLET_LIMITS = {
  /** daily_send_limit (refuse): total sent per calendar day in Bangladesh time, by e-KYC tier. */
  daily_send: { full: 25_000, basic: 5_000 },
  /** monthly_send_limit (refuse): total sent per calendar month in Bangladesh time, every tier. */
  monthly_send: { all: 300_000 },
  /** velocity (hold): payment attempts per wallet in the window; the next one is held. */
  velocity: { max_attempts: 5, window_minutes: 10 },
  /** cashout_after_cashin (hold): cash-out above this, same day as a cash-in of at least cashin_min, from a new device. */
  cashout_after_cashin: { cashout_above: 5_000, cashin_min: 10_000 },
  /**
   * amount_spike (hold): a payment of at least `floor` that is over `multiple` times the wallet's
   * average successful payment in the last `days` days, once it has `min_payments` there.
   */
  amount_spike: { floor: 5_000, multiple: 3, days: 7, min_payments: 3 },
} as const;

export const WALLET_RULES = [
  {
    name: "daily_send_limit",
    action: "refuse",
    applies_to: ["send"],
    condition: `Today's sends plus this one would exceed Tk ${WALLET_LIMITS.daily_send.full.toLocaleString("en-IN")} (Tk ${WALLET_LIMITS.daily_send.basic.toLocaleString("en-IN")} on the basic tier).`,
  },
  {
    name: "monthly_send_limit",
    action: "refuse",
    applies_to: ["send"],
    condition: `This month's sends plus this one would exceed Tk ${WALLET_LIMITS.monthly_send.all.toLocaleString("en-IN")}.`,
  },
  {
    name: "velocity",
    action: "hold",
    applies_to: ["send", "merchant_pay", "cash_out"],
    condition: `More than ${WALLET_LIMITS.velocity.max_attempts} payment attempts from one wallet in ${WALLET_LIMITS.velocity.window_minutes} minutes: the next one is held.`,
  },
  {
    name: "cashout_after_cashin",
    action: "hold",
    applies_to: ["cash_out"],
    condition: `A cash-out above Tk ${WALLET_LIMITS.cashout_after_cashin.cashout_above.toLocaleString("en-IN")} on the same day as a cash-in of Tk ${WALLET_LIMITS.cashout_after_cashin.cashin_min.toLocaleString("en-IN")} or more, from a device first seen that day.`,
  },
  {
    name: "amount_spike",
    action: "hold",
    applies_to: ["send", "merchant_pay", "cash_out"],
    condition: `A payment of Tk ${WALLET_LIMITS.amount_spike.floor.toLocaleString("en-IN")} or more that is over ${WALLET_LIMITS.amount_spike.multiple}× this wallet's average payment in the last ${WALLET_LIMITS.amount_spike.days} days (only once it has made ${WALLET_LIMITS.amount_spike.min_payments} or more payments in those days).`,
  },
] as const;
