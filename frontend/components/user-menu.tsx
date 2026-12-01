"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { accountLabel, homeFor, useSession } from "@/frontend/lib/session";
import { initials } from "@/frontend/lib/format";
import { buttonClass } from "@/frontend/components/ui/button";

/**
 * Right side of the header: who is signed in and a way out (1024px and up; below that they live in
 * the Menu sheet), or a sign-in link at every size.
 */
export function UserMenu() {
  const { me, status, signOut } = useSession();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  if (status === "loading") return <span className="ml-auto h-9 w-28 animate-pulse rounded-full bg-line-soft" aria-hidden />;


  if (!me) {
    return (
      // Below 640px the Menu sheet carries Sign in (the header has no room for both).
      <Link href="/login" className={buttonClass("primary", "sm", "ml-auto whitespace-nowrap text-white max-sm:hidden")}>
        Sign in
      </Link>
    );
  }

  return (
    <div className="ml-auto hidden items-center gap-2 lg:flex">
      <Link href={homeFor(me.role)} className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 text-ink no-underline hover:bg-paper">
        <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-neel-wash stretch-narrow text-lg font-bold text-neel">
          {initials(me.name)}
        </span>
        <span className="hidden leading-tight sm:block">
          <span className="block text-sm font-semibold">{me.name}</span>
          <span className="block text-xs text-ink-3">{accountLabel(me)}</span>
        </span>
      </Link>
      <button
        type="button"
        onClick={async () => {
          setLeaving(true);
          await signOut();
          setLeaving(false);
          router.push("/login");
        }}
        disabled={leaving}
        className={buttonClass("quiet", "sm")}
      >
        <LogOut aria-hidden size={18} strokeWidth={1.75} />
        <span className="hidden sm:inline">Sign out</span>
        <span className="sr-only sm:hidden">Sign out</span>
      </button>
    </div>
  );
}
