"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/frontend/lib/cn";
import type { NavItem } from "@/frontend/lib/nav";

/**
 * Section tabs under the header (wallet, agent desk, …). The current one is neel.
 * It reads the URL, so it sits in its own Suspense: layouts can use it on dynamic routes
 * (/store/p/[id]) without blocking prerendering. The fallback is the same tabs, none marked.
 */
/** `hideOnPhone`: the customer pages use the bottom tab bar on phones instead (BottomNav). */
export function SectionNav({ items, label, hideOnPhone }: { items: NavItem[]; label: string; hideOnPhone?: boolean }) {
  return (
    <Suspense fallback={<Tabs items={items} label={label} path={null} hideOnPhone={hideOnPhone} />}>
      <CurrentTabs items={items} label={label} hideOnPhone={hideOnPhone} />
    </Suspense>
  );
}

function CurrentTabs({ items, label, hideOnPhone }: { items: NavItem[]; label: string; hideOnPhone?: boolean }) {
  return <Tabs items={items} label={label} path={usePathname()} hideOnPhone={hideOnPhone} />;
}

function Tabs({ items, label, path, hideOnPhone }: { items: NavItem[]; label: string; path: string | null; hideOnPhone?: boolean }) {
  return (
    <nav aria-label={label} className={cn("-mx-5 mb-6 overflow-x-auto px-5 print:hidden", hideOnPhone && "hidden md:block")}>
      <ul className="flex min-w-max gap-1 border-b border-line">
        {items.map((i) => {
          const on = path !== null && (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/"));
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={on ? "page" : undefined}
                className={cn("-mb-px block border-b-[3px] px-3 py-2.5 text-[15px] font-medium no-underline", on ? "border-neel text-neel" : "border-transparent text-ink-2 hover:text-ink")}
              >
                {i.label}
                {i.badge !== undefined && (
                  <>
                    <span aria-hidden className="stretch-semi ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-neel-fill px-1.5 text-xs font-bold text-white">
                      {i.badge}
                    </span>
                    <span className="sr-only">({i.badge})</span>
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
