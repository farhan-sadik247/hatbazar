"use client";

// The Store / Bazar tabs, with the item count on the Bag tab when the bag holds something.

import { useBagSummary } from "@/frontend/lib/bag";
import { STORE_PATH, type ShopStore } from "@/frontend/lib/shop-types";
import type { NavItem } from "@/frontend/lib/nav";
import { SectionNav } from "@/frontend/components/section-nav";

export function ShopNav({ store, items }: { store: ShopStore; items: NavItem[] }) {
  const bag = useBagSummary(store);
  const bagHref = `${STORE_PATH[store]}/bag`;
  const withBadge = items.map((i) => (i.href === bagHref && bag && bag.items > 0 ? { ...i, badge: bag.items } : i));
  return <SectionNav items={withBadge} label={store === "shop" ? "Store" : "Bazar"} />;
}
