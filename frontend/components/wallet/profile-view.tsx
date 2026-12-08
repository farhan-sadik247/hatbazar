"use client";

// Profile: who this wallet belongs to, as GET /api/v1/me returns it (never the NID), and Change PIN.

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { ROLE_LABEL, useMe, useSession } from "@/frontend/lib/session";
import { tk, walletId } from "@/frontend/lib/format";
import { useApi } from "@/frontend/lib/hooks";
import { Notice } from "@/frontend/components/ui/notice";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { ChangePinForm } from "@/frontend/components/auth/change-pin-form";

type Fees = { products: { wallet: { limits: { daily_send: { full: number; basic: number } } } } };

// The limits come from GET /api/v1/fees (the same numbers the payments use), never typed in here.
function TierNote() {
  const { data } = useApi<Fees>("/api/v1/fees");
  const limit = data?.products.wallet.limits.daily_send;
  if (!limit) return null;
  return (
    <Notice tone="info" className="mt-4">
      Basic tier: daily send limit {tk(limit.basic)}. Full tier: {tk(limit.full)}.
    </Notice>
  );
}

export function ProfileView({ kicker = "HatPay" }: { kicker?: string }) {
  const me = useMe();
  const { signOut } = useSession();
  const router = useRouter();

  return (
    <div className="max-w-xl">
      <PageHeader kicker={kicker} title="Profile" />
      <Panel>
        <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-3 text-[15px]">
          <dt className="text-ink-3">Name</dt>
          <dd className="font-semibold">{me.name}</dd>
          <dt className="text-ink-3">Wallet id</dt>
          <dd className="stretch-semi font-semibold tracking-[0.04em]">{walletId(me.wallet_id)}</dd>
          <dt className="text-ink-3">Account</dt>
          <dd>{ROLE_LABEL[me.role]}</dd>
          <dt className="text-ink-3">City</dt>
          <dd>{me.city}</dd>
          <dt className="text-ink-3">Tier</dt>
          <dd>{me.tier === "full" ? "Full" : "Basic (lower send limits; see the fees page)"}</dd>
          <dt className="text-ink-3">ID on file</dt>
          <dd className="stretch-semi tracking-[0.04em]">{me.masked_id ?? "–"}</dd>
        </dl>
        {me.role === "customer" && me.tier !== "full" && <TierNote />}
        <p className="mt-4 text-[13px] text-ink-3">Only a masked form of the ID is kept for display. The full NID is never shown or exported.</p>
      </Panel>
      <ChangePinForm />
      <div className="mt-5 flex flex-wrap gap-2">
        <LinkButton href="/fees" variant="quiet">
          Fees, limits and rules
        </LinkButton>
        <Button
          variant="danger"
          icon={<LogOut aria-hidden size={18} strokeWidth={1.75} />}
          onClick={async () => {
            await signOut();
            router.push("/login");
          }}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}
