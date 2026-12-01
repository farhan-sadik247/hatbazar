"use client";

// The Menu button and sheet below 1024px: who is signed in, the same links as the desktop header,
// fees, and signing in or out. A native <dialog> keeps focus inside and closes on Escape; it also
// closes on navigation and on a tap outside the sheet.

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import { accountLabel, homeFor, useSession } from "@/frontend/lib/session";
import { FEES_LINK, mainLinks } from "@/frontend/lib/site-links";
import { initials, walletId } from "@/frontend/lib/format";
import { buttonClass } from "@/frontend/components/ui/button";
import { cn } from "@/frontend/lib/cn";

export function MobileMenu() {
  return (
    <Suspense fallback={null}>
      <MenuSheet />
    </Suspense>
  );
}

function MenuSheet() {
  const { me, status, signOut } = useSession();
  const path = usePathname();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [leaving, setLeaving] = useState(false);

  const close = () => ref.current?.close();

  // Any navigation (a link here, back/forward) closes the sheet.
  useEffect(() => {
    ref.current?.close();
  }, [path]);

  if (status === "loading") return null;
  const links = mainLinks(me);

  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        aria-haspopup="dialog"
        // Signed in: the account lives in this sheet, so Menu sits at the right edge. Signed out: below
        // 640px Menu is alone on the right; from 640px it follows the header's Sign in button.
        className={cn(buttonClass("quiet", "sm"), "lg:hidden", me ? "ml-auto" : "ml-auto sm:ml-0")}
      >
        <Menu aria-hidden size={18} strokeWidth={1.75} />
        Menu
      </button>

      <dialog
        ref={ref}
        aria-label="Menu"
        onClick={(e) => {
          if (e.target === ref.current) close();
        }}
        className="m-0 ml-auto h-dvh max-h-none w-[min(22rem,100vw)] max-w-none bg-surface p-0 text-ink backdrop:bg-ink/40 lg:hidden"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-16 items-center justify-between border-b border-line px-5">
            <span lang="bn" className="stretch-narrow relative text-[1.4rem] font-bold leading-none after:absolute after:inset-x-0 after:-bottom-[5px] after:h-1 after:rounded-sm after:bg-haldi">
              হাটবাজার
            </span>
            <button type="button" onClick={close} className={buttonClass("quiet", "sm")}>
              <X aria-hidden size={18} strokeWidth={1.75} />
              Close
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5">
            {me && (
              <Link href={homeFor(me.role)} className="mb-5 flex items-center gap-3 rounded-field bg-paper p-3 text-ink no-underline">
                <span aria-hidden className="stretch-narrow flex size-11 shrink-0 items-center justify-center rounded-full bg-neel-wash text-xl font-bold text-neel">
                  {initials(me.name)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{me.name}</span>
                  <span className="block text-[13px] text-ink-3">
                    {accountLabel(me)}, {walletId(me.wallet_id)}
                  </span>
                </span>
              </Link>
            )}

            <nav aria-label="Site">
              <ul className="grid gap-1">
                {links.map((l) => {
                  const on = l.match(path);
                  return (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        aria-current={on ? "page" : undefined}
                        className={cn("flex min-h-12 items-center rounded-field px-3 text-[17px] font-medium no-underline", on ? "bg-neel-wash text-neel-deep" : "text-ink hover:bg-paper")}
                      >
                        {l.label}
                      </Link>
                    </li>
                  );
                })}
                {me && (
                  <li>
                    <Link
                      href={FEES_LINK.href}
                      aria-current={FEES_LINK.match(path) ? "page" : undefined}
                      className={cn("flex min-h-12 items-center rounded-field px-3 text-[17px] font-medium no-underline", FEES_LINK.match(path) ? "bg-neel-wash text-neel-deep" : "text-ink hover:bg-paper")}
                    >
                      {FEES_LINK.label}
                    </Link>
                  </li>
                )}
              </ul>
            </nav>
          </div>

          <div className="border-t border-line px-5 py-4">
            {me ? (
              <button
                type="button"
                disabled={leaving}
                onClick={async () => {
                  setLeaving(true);
                  await signOut();
                  setLeaving(false);
                  close();
                  router.push("/login");
                }}
                className={buttonClass("quiet", "md", "w-full")}
              >
                <LogOut aria-hidden size={18} strokeWidth={1.75} />
                Sign out
              </button>
            ) : (
              <div className="grid gap-2">
                <Link href="/login" className={buttonClass("primary", "md", "w-full text-white")}>
                  Sign in
                </Link>
                <Link href="/register" className={buttonClass("quiet", "md", "w-full")}>
                  Open a wallet
                </Link>
              </div>
            )}
            <p className="mt-3 text-center text-xs text-ink-3">Test money only. No real customer, NID or provider.</p>
          </div>
        </div>
      </dialog>
    </>
  );
}
