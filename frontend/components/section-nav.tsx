"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/frontend/lib/cn";

export type NavItem = { href: string; label: string; exact?: boolean };

/** Section tabs under the header (wallet, agent desk, …). The current one is neel. */
export function SectionNav({ items, label }: { items: NavItem[]; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="-mx-5 mb-6 overflow-x-auto px-5">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {items.map((i) => {
          const on = i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/");
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={on ? "page" : undefined}
                className={cn("-mb-px block border-b-[3px] px-3 py-2.5 text-[15px] font-medium no-underline", on ? "border-neel text-neel" : "border-transparent text-ink-2 hover:text-ink")}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export const WALLET_NAV: NavItem[] = [
  { href: "/wallet", label: "Home", exact: true },
  { href: "/pay/send", label: "Send" },
  { href: "/pay/merchant", label: "Pay a shop" },
  { href: "/pay/cash-out", label: "Cash-out" },
  { href: "/wallet/history", label: "History" },
  { href: "/wallet/profile", label: "Profile" },
];

export const AGENT_NAV: NavItem[] = [
  { href: "/agent", label: "Desk", exact: true },
  { href: "/agent/cash-in", label: "Cash-in" },
  { href: "/agent/history", label: "History" },
];
