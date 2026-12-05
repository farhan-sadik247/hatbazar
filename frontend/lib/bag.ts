"use client";

// What is in a bag, for indicators (the Bag tab badge, the header bag button). Read from
// GET /api/v1/bag for signed-in customers. Any screen that changes a bag (add, change quantity,
// empty, place an order) calls notifyBagChanged(), and every indicator on the page updates.

import { useEffect } from "react";
import { useApi } from "./hooks";
import { useSession } from "./session";
import type { Bag, Bags, ShopStore } from "./shop-types";

const EVENT = "hb:bag-changed";

/** Tell indicators a bag changed. Pass the new bag when the API returned it (no refetch needed). */
export function notifyBagChanged(store: ShopStore, bag?: Bag | null) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { store, bag: bag ?? null } }));
}

/** Items and subtotal of one bag, or null when nobody (or not a customer) is signed in. */
export function useBagSummary(store: ShopStore): { items: number; subtotal: number } | null {
  const { me } = useSession();
  const customer = me?.role === "customer";
  const { data, reload } = useApi<Bags>(customer ? "/api/v1/bag" : null, { store });

  useEffect(() => {
    if (!customer) return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ store: ShopStore }>).detail;
      if (d.store === store) reload();
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [customer, store, reload]);

  const bag = data?.[store];
  return customer && bag ? { items: bag.items, subtotal: bag.subtotal } : null;
}
