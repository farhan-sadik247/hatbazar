"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { homeFor, ROLE_LABEL, useSession } from "@/frontend/lib/session";
import { initials } from "@/frontend/lib/format";
import { buttonClass } from "@/frontend/components/ui/button";

/** Right side of the header: who is signed in and a way out, or a sign-in link. */
export function UserMenu() {
  const { me, status, signOut } = useSession();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  if (status === "loading") return <span className="ml-auto h-9 w-28 animate-pulse rounded-full bg-line-soft" aria-hidden />;

  if (!me) {
    return (
      <Link href="/login" className={buttonClass("primary", "sm", "ml-auto whitespace-nowrap text-white")}>
        Sign in
      </Link>
    );
  }

  return (
    <div className="ml-auto flex items-center gap-2">
      <Link href={homeFor(me.role)} className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 text-ink no-underline hover:bg-paper">
        <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-neel-wash stretch-narrow text-lg font-bold text-neel">
          {initials(me.name)}
        </span>
        <span className="hidden leading-tight sm:block">
          <span className="block text-sm font-semibold">{me.name}</span>
          <span className="block text-xs text-ink-3">{ROLE_LABEL[me.role]}</span>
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
