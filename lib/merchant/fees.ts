// Group 2 fees, in ONE place. Settlement fee: PROPOSED value from docs/PLAN.md decision D3
// (1% of takings, paid by the shop). The product lead confirms it. Pure: no database, unit-tested.

export const MERCHANT_FEES = {
  /** Customer paying a shop: free (the same number Group 1's quote uses, lib/wallet/fees.ts). */
  merchant_pay: { label: "Pay a shop (customer)", fee: "Free", paid_by: "nobody" },
  /** Moving unsettled takings to the settled balance: percent of the amount, whole taka. */
  settlement: { label: "Settlement (shop)", kind: "percent" as const, value: 1, paid_by: "shop" },
};

/** The settlement fee for an amount: 1% rounded to the nearest taka (Tk 3,460 → Tk 35). Same rounding as the database. */
export function settlementFee(amount: number): number {
  return Math.round((amount * MERCHANT_FEES.settlement.value) / 100);
}

/** What the "Settle now" screen shows before the PIN. */
export function settlementQuote(unsettled: number) {
  const fee = settlementFee(unsettled);
  return { amount: unsettled, fee, net: unsettled - fee };
}

/** Group 2's public sheet for GET /api/v1/fees. */
export function merchantFeeSheet() {
  return {
    group: 2,
    name: "Hatbazar Pay by QR",
    fees: [
      { type: "merchant_pay", label: MERCHANT_FEES.merchant_pay.label, fee: MERCHANT_FEES.merchant_pay.fee, paid_by: "nobody" },
      {
        type: "settlement",
        label: MERCHANT_FEES.settlement.label,
        fee: `${MERCHANT_FEES.settlement.value}% of the amount settled, rounded to the taka`,
        kind: "percent",
        value: MERCHANT_FEES.settlement.value,
        paid_by: "shop",
      },
    ],
    settlement: {
      moves: "MU- (unsettled takings) → MS- (settled balance), fee to SYS-FEE",
      who: "the shop (Settle now, with PIN), the ops desk (all shops), or the evening job at 21:30",
    },
    rules: "Customer payments to shops use the wallet rules (velocity, amount_spike). Held payments never reach takings.",
  };
}
