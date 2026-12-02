// Groups 3 + 4 fraud-rule thresholds, in ONE place. DECIDED, docs/PLAN.md decision D6 (shops), 2026-11-30.
// The database functions place_order(), capture_payment() and pay_order_hatpay() apply them
// (g3_shop_rules.sql, g3_hatpay_checkout.sql);
// this file only supplies the numbers.

export const SHOP_LIMITS = {
  /** high_cod (hold): a cash-on-delivery order whose total is above this waits for the ops desk. */
  high_cod: { above: 5_000 },
  /** checkout_velocity (hold): this many payment attempts by one buyer in the window → the next is held. */
  checkout_velocity: { max_attempts: 5, window_minutes: 10 },
} as const;

/** The shape the database functions read (p_rules). */
export const SHOP_RULES_DB = {
  high_cod_above: SHOP_LIMITS.high_cod.above,
  velocity_max_attempts: SHOP_LIMITS.checkout_velocity.max_attempts,
  velocity_window_minutes: SHOP_LIMITS.checkout_velocity.window_minutes,
};

export const SHOP_RULES = [
  {
    name: "amount_mismatch",
    action: "refuse",
    applies_to: ["checkout (MFS)"],
    condition: "The payment service approved a different amount from the order total. Nothing is taken; the buyer pays again.",
  },
  {
    name: "checkout_velocity",
    action: "hold",
    applies_to: ["checkout (MFS)", "checkout (HatPay)"],
    condition: `More than ${SHOP_LIMITS.checkout_velocity.max_attempts} payment attempts by one buyer in ${SHOP_LIMITS.checkout_velocity.window_minutes} minutes (Test MFS payments and HatPay checkouts together): the next checkout is held.`,
  },
  {
    name: "high_cod",
    action: "hold",
    applies_to: ["order (cash on delivery)"],
    condition: `A cash-on-delivery order above Tk ${SHOP_LIMITS.high_cod.above.toLocaleString("en-IN")} is held until the ops desk releases it.`,
  },
] as const;
