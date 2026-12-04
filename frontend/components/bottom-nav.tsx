"use client";

// The phone tab bar from the design (frame W3): Wallet · Shop · History · Profile.
// Only for signed-in customers, below 1024px (the header links take over above), not on sign-in pages.
// A spacer keeps page content clear of the fixed bar.

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, ShoppingBag, UserRound, WalletMinimal } from "lucide-react";
import { useSession } from "@/frontend/lib/session";
import { cn } from "@/frontend/lib/cn";

const TABS = [
  { href: "/wallet", label: "Wallet", icon: WalletMinimal, match: (p: string) => p === "/wallet" || p.startsWith("/pay") },
  { href: "/store", label: "Shop", icon: ShoppingBag, match: (p: string) => /^\/(store|bazar|orders|mock-pay)(\/|$)/.test(p) },
  { href: "/wallet/history", label: "History", icon: History, match: (p: string) => p.startsWith("/wallet/history") || p.startsWith("/txn") },
  { href: "/wallet/profile", label: "Profile", icon: UserRound, match: (p: string) => p.startsWith("/wallet/profile") },
];

export function BottomNav() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}

function Bar() {
  const { me } = useSession();
  const path = usePathname();
  if (me?.role !== "customer" || path.startsWith("/login") || path.startsWith("/register")) return null;
  return (
    <>
      <div aria-hidden className="h-16 lg:hidden" />
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
        <ul className="flex h-16">
          {TABS.map((t) => {
            const on = t.match(path);
            return (
              <li key={t.href} className="flex-1">
                <Link
                  href={t.href}
                  aria-current={on ? "page" : undefined}
                  className={cn("flex h-full flex-col items-center justify-center gap-[3px] text-[11px] no-underline", on ? "font-semibold text-neel" : "font-medium text-ink-3")}
                >
                  <t.icon aria-hidden size={20} strokeWidth={1.75} />
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
