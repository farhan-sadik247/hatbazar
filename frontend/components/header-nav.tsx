"use client";

// Links in the site header at 1024px and up (below that, the Menu button opens the same links).

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/frontend/lib/session";
import { mainLinks } from "@/frontend/lib/site-links";
import { cn } from "@/frontend/lib/cn";

export function HeaderNav() {
  return (
    <Suspense fallback={null}>
      <Links />
    </Suspense>
  );
}

function Links() {
  const { me, status } = useSession();
  const path = usePathname();
  if (status === "loading") return null;
  return (
    <nav aria-label="Site" className="hidden lg:block print:hidden">
      <ul className="flex items-center gap-1">
        {mainLinks(me).map((i) => {
          const on = i.match(path);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={on ? "page" : undefined}
                className={cn("rounded-lg px-3 py-2 text-[15px] font-medium no-underline", on ? "bg-neel-wash text-neel-deep" : "text-ink-2 hover:bg-paper hover:text-ink")}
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
