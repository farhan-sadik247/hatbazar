"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/frontend/lib/cn";

import type { NavItem } from "@/frontend/lib/nav";

/** Section tabs under the header (wallet, agent desk, …). The current one is neel. */
export function SectionNav({ items, label }: { items: NavItem[]; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="-mx-5 mb-6 overflow-x-auto px-5 print:hidden">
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
