// Groups 3 + 4 charges, in ONE place. PROPOSED values from docs/PLAN.md: D4 (delivery and COD
// charge) and D5 (Bazar commission). The product leads confirm them. The database function
// place_order() gets these numbers as a parameter, so the preview and the order cannot differ.
// Pure: no database, unit-tested.
import { SHOP_LIMITS, SHOP_RULES } from "./rules";

export const SHOP_FEES = {
  /** Delivery fee by the delivery city; every other city pays `other`. */
  delivery: { Dhaka: 60, other: 120 } as Record<string, number>,
  /** Cash-on-delivery handling charge, paid by the buyer, only on COD orders. */
  cod_fee: 20,
  /** Bazar commission: percent of the item total, taken from the seller's share at release. */
  commission_pct: 5,
};

export type ShopStore = "shop" | "market";
export type PayMethod = "mfs" | "cod";

export function deliveryFee(city: string): number {
  return SHOP_FEES.delivery[city] ?? SHOP_FEES.delivery.other;
}

/** What the buyer pays (and, for the Bazar, the commission the seller will give up). Same maths as place_order(). */
export function priceOrder(store: ShopStore, method: PayMethod, city: string, subtotal: number) {
  const delivery = deliveryFee(city);
  const cod_fee = method === "cod" ? SHOP_FEES.cod_fee : 0;
  const commission = store === "market" ? Math.round((subtotal * SHOP_FEES.commission_pct) / 100) : 0;
  return { subtotal, delivery, cod_fee, total: subtotal + delivery + cod_fee, commission };
}

/** Groups 3 + 4's public sheet for GET /api/v1/fees. */
export function shopFeeSheet() {
  return {
    groups: [3, 4],
    name: "Hatbazar Store and Bazar",
    delivery: { Dhaka: SHOP_FEES.delivery.Dhaka, every_other_city: SHOP_FEES.delivery.other, paid_by: "buyer" },
    cod_fee: { value: SHOP_FEES.cod_fee, paid_by: "buyer", applies_to: "cash-on-delivery orders only" },
    bazar_commission: { percent: SHOP_FEES.commission_pct, of: "the item total", paid_by: "seller, at release" },
    payment: "MFS through Hatbazar Pay (test), or cash on delivery. An MFS order is paid only after the server checks the payment.",
    limits: SHOP_LIMITS,
    rules: SHOP_RULES,
  };
}
