"use client";

// The bag button in a shop's page header: quiet when empty, filled neel with a count bubble
// when it holds something, so a full bag is visible at a glance.

import { ShoppingBag } from "lucide-react";
import { useBagSummary } from "@/frontend/lib/bag";
import { tk } from "@/frontend/lib/format";
import { STORE_PATH, type ShopStore } from "@/frontend/lib/shop-types";
import { LinkButton } from "@/frontend/components/ui/button";

export function BagButton({ store }: { store: ShopStore }) {
  const bag = useBagSummary(store);
  if (!bag) return null;
  const full = bag.items > 0;
  return (
    <LinkButton
      href={`${STORE_PATH[store]}/bag`}
      variant={full ? "primary" : "quiet"}
      aria-label={full ? `Bag: ${bag.items} item${bag.items === 1 ? "" : "s"}, ${tk(bag.subtotal)}` : "Bag: empty"}
      icon={
        <span className="relative">
          <ShoppingBag aria-hidden size={20} strokeWidth={1.75} />
          {full && (
            <span aria-hidden className="stretch-semi absolute -right-2.5 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-haldi px-1 text-[11px] font-bold leading-none text-ink">
              {bag.items}
            </span>
          )}
        </span>
      }
    >
      <span className="ml-1">{full ? `Bag · ${tk(bag.subtotal)}` : "Bag is empty"}</span>
    </LinkButton>
  );
}
