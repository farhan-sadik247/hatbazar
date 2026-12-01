"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { ChevronDown, House, LogOut, UserRound } from "lucide-react";
import { accountLabel, homeFor, useSession, type Me } from "@/frontend/lib/session";
import { initials, walletId } from "@/frontend/lib/format";
import { buttonClass } from "@/frontend/components/ui/button";
import { cn } from "@/frontend/lib/cn";

/**
 * Right side of the header (1024px and up; below that the account lives in the Menu sheet):
 * the person's name opens a small menu with their home, their profile and Sign out. Or a
 * Sign in button when nobody is signed in.
 *
 * A disclosure, not an ARIA menu: a button with aria-expanded and a panel of ordinary links and
 * a button, so Tab works as everywhere else. Escape, a click outside and a page change close it.
 */

const HOME_LABEL: Record<Me["role"], string> = {
  customer: "Wallet home",
  agent: "Agent desk",
  merchant: "Merchant desk",
  seller: "Seller desk",
  admin: "Ops desk",
};

const PROFILE: Partial<Record<Me["role"], string>> = {
  customer: "/wallet/profile",
  merchant: "/merchant/profile",
  seller: "/seller/profile",
};

/** Reads the URL (to close on a page change), so it sits in its own Suspense like HeaderNav. */
export function UserMenu() {
  return (
    <Suspense fallback={<Placeholder />}>
      <Account />
    </Suspense>
  );
}

function Placeholder() {
  return <span className="h-9 w-28 animate-pulse rounded-full bg-line-soft max-lg:hidden" aria-hidden />;
}

function Account() {
  const { me, status, signOut } = useSession();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Close on a page change (a link in the panel was followed, or the back button).
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (status === "loading") return <Placeholder />;

  if (!me) {
    return (
      // Below 640px the Menu sheet carries Sign in (the header has no room for both).
      <Link href="/login" className={buttonClass("primary", "sm", "whitespace-nowrap text-white max-sm:hidden")}>
        Sign in
      </Link>
    );
  }

  const profile = PROFILE[me.role];
  const item = "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-[15px] font-medium text-ink no-underline hover:bg-paper";

  return (
    <div ref={box} className="relative hidden lg:block">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={cn("flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2.5 text-left text-ink hover:bg-paper", open && "bg-paper")}
      >
        <span aria-hidden className="stretch-narrow flex size-9 items-center justify-center rounded-full bg-neel-wash text-lg font-bold text-neel">
          {initials(me.name)}
        </span>
        <span className="leading-tight">
          <span className="block text-sm font-semibold">{me.name}</span>
          <span className="block text-xs text-ink-3">{accountLabel(me)}</span>
        </span>
        <ChevronDown aria-hidden size={16} strokeWidth={2} className={cn("text-ink-3 transition-transform", open && "rotate-180")} />
        <span className="sr-only">, account menu</span>
      </button>

      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 top-[calc(100%+8px)] z-20 w-64 rounded-field border border-line bg-surface p-1.5 shadow-[0_12px_32px_rgba(21,23,46,0.16)]"
      >
        <div className="border-b border-line-soft px-3 pb-2.5 pt-2">
          <p className="truncate font-semibold">{me.name}</p>
          <p className="stretch-semi text-[13px] tracking-[0.04em] text-ink-3">{walletId(me.wallet_id)}</p>
        </div>
        <ul className="py-1">
          <li>
            <Link href={homeFor(me.role)} className={item}>
              <House aria-hidden size={18} strokeWidth={1.75} className="text-ink-3" />
              {HOME_LABEL[me.role]}
            </Link>
          </li>
          {profile && (
            <li>
              <Link href={profile} className={item}>
                <UserRound aria-hidden size={18} strokeWidth={1.75} className="text-ink-3" />
                Profile
              </Link>
            </li>
          )}
        </ul>
        <div className="border-t border-line-soft pt-1">
          <button
            type="button"
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              await signOut();
              setLeaving(false);
              setOpen(false);
              router.push("/login");
            }}
            className={cn(item, "text-chili disabled:opacity-55")}
          >
            <LogOut aria-hidden size={18} strokeWidth={1.75} />
            {leaving ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </div>
    </div>
  );
}
