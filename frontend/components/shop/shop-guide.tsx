"use client";

// "Which shop is which", at the top of the Store and the Bazar catalogues. The two look alike,
// but they are different products: the Store is Hatbazar's own shop (Group 3); the Bazar is a
// marketplace of independent sellers with escrow (Group 4). The current one is marked; the other
// is a link.

import Link from "next/link";
import { Store, Users } from "lucide-react";
import { cn } from "@/frontend/lib/cn";
import type { ShopStore } from "@/frontend/lib/shop-types";

const SHOPS: { store: ShopStore; href: string; name: string; who: string; how: string; icon: typeof Store }[] = [
  {
    store: "shop",
    href: "/store",
    name: "Store",
    who: "Hatbazar's own shop. Hatbazar sells and delivers pantry and home goods.",
    how: "Pay from your HatPay wallet, on Test MFS, or cash on delivery. Paid once the server checks the payment.",
    icon: Store,
  },
  {
    store: "market",
    href: "/bazar",
    name: "Bazar",
    who: "A marketplace of independent sellers: weavers, growers and makers across the country.",
    how: "Your money waits in escrow and reaches the seller only after you confirm delivery.",
    icon: Users,
  },
];

export function ShopGuide({ current }: { current: ShopStore }) {
  return (
    <div role="group" aria-label="Which shop is which" className="mb-6 grid gap-3 sm:grid-cols-2">
      {SHOPS.map((s) => {
        const on = s.store === current;
        const Icon = s.icon;
        const body = (
          <>
            <span aria-hidden className={cn("mt-0.5 shrink-0", on ? "text-neel" : "text-ink-3")}>
              <Icon size={20} strokeWidth={1.75} />
            </span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{s.name}</span>
                {on ? (
                  <span className="rounded-full bg-neel-fill px-2 py-0.5 text-[11px] font-semibold text-white">You are here</span>
                ) : (
                  <span className="text-[13px] font-semibold text-neel">Go to the {s.name} →</span>
                )}
              </span>
              <span className="mt-0.5 block text-[13px] text-ink-2">{s.who}</span>
              <span className="block text-[13px] text-ink-3">{s.how}</span>
            </span>
          </>
        );
        const box = cn("flex gap-3 rounded-field border-[1.5px] p-4", on ? "border-neel bg-neel-wash" : "border-line bg-surface");
        return on ? (
          <div key={s.store} className={box} aria-current="page">
            {body}
          </div>
        ) : (
          <Link key={s.store} href={s.href} className={cn(box, "no-underline hover:border-neel")}>
            {body}
          </Link>
        );
      })}
    </div>
  );
}
