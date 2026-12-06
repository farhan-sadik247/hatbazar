"use client";

// The landing page's buttons, by who is signed in: signed out → open a wallet / sign in;
// signed in → straight to their own home (wallet or desk). Nothing shows while /me is read,
// so the buttons never flip from one set to the other.

import { ArrowRight } from "lucide-react";
import { homeFor, useSession } from "@/frontend/lib/session";
import { LinkButton } from "@/frontend/components/ui/button";

const HOME_WORD: Record<string, string> = {
  customer: "Go to your wallet",
  agent: "Go to the agent desk",
  merchant: "Go to the merchant desk",
  seller: "Go to the seller desk",
  admin: "Go to the ops desk",
};

export function LandingActions() {
  const { me, status } = useSession();
  if (status === "loading") return <div aria-hidden className="h-12" />;
  if (me) {
    return (
      <div className="flex flex-wrap gap-2">
        <LinkButton href={homeFor(me.role)} icon={<ArrowRight aria-hidden size={18} strokeWidth={1.75} />}>
          {HOME_WORD[me.role] ?? "Go to your home"}
        </LinkButton>
        <LinkButton href="/store" variant="quiet">
          Shop the Store
        </LinkButton>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <LinkButton href="/register" icon={<ArrowRight aria-hidden size={18} strokeWidth={1.75} />}>
        Open a HatPay wallet
      </LinkButton>
      <LinkButton href="/login" variant="quiet">
        Sign in
      </LinkButton>
    </div>
  );
}
