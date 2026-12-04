"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { accountLabel, homeFor, ROLE_LABEL, useSession, type Role } from "@/frontend/lib/session";
import { Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

/**
 * Shows its children only to the given roles. Signed out → the sign-in page, then back here.
 * Wrong role → a notice with a link to that person's own desk. Comfort only: the API checks too.
 */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me, status, leftOnPurpose } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // An expired or missing session comes back here after sign-in; a deliberate sign-out does not
    // (the next person to sign in may have another role).
    if (status === "signed-out") router.replace(leftOnPurpose ? "/login" : `/login?next=${encodeURIComponent(pathname)}`);
  }, [status, leftOnPurpose, router, pathname]);

  if (status === "loading") return <Loading label="Checking who is signed in" />;
  if (status === "signed-out" || !me) return <Loading label="Taking you to sign in" />;

  if (!roles.includes(me.role)) {
    const need = roles.map((r) => ROLE_LABEL[r].toLowerCase()).join(" or ");
    return (
      <div className="max-w-xl">
        <Notice tone="info" title="This page is for another kind of account">
          It needs a {need} account. You are signed in as {accountLabel(me).toLowerCase()} ({me.name}).{" "}
          <Link href={homeFor(me.role)}>Go to your page</Link>.
        </Notice>
      </div>
    );
  }

  return <>{children}</>;
}
