"use client";

// The shop's profile: who it is (GET /api/v1/me via useMe) and its two balances (GET /api/v1/balance).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe, useSession } from "@/frontend/lib/session";
import { walletId } from "@/frontend/lib/format";
import { Button } from "@/frontend/components/ui/button";
import { Money, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type Balance = { accounts: { code: string; balance: number }[] };

export function MerchantProfile() {
  const me = useMe();
  const { signOut } = useSession();
  const router = useRouter();
  const { data, error, loading } = useApi<Balance>("/api/v1/balance");

  const unsettled = data?.accounts.find((a) => a.code.startsWith("MU-"));
  const settled = data?.accounts.find((a) => a.code.startsWith("MS-"));

  return (
    <div className="max-w-2xl">
      <PageHeader kicker="HatPay QR · merchant desk" title="Profile" />
      <div className="grid gap-5">
        <Panel title={me.name}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
            <dt className="text-ink-3">Shop code</dt>
            <dd className="stretch-semi font-semibold tracking-[0.03em]">M-{me.wallet_id}</dd>
            <dt className="text-ink-3">Wallet number</dt>
            <dd className="stretch-semi">{walletId(me.wallet_id)}</dd>
            <dt className="text-ink-3">City</dt>
            <dd>{me.city}</dd>
          </dl>
        </Panel>

        <ErrorNotice error={error} />
        {!data && loading && <Loading label="Reading your balances" />}
        {data && (
          <div className="grid gap-4 sm:grid-cols-2">
            <StatCard label="Unsettled" value={<Money amount={unsettled?.balance ?? 0} />} note={unsettled?.code} />
            <StatCard label="Settled" value={<Money amount={settled?.balance ?? 0} />} note={settled?.code} />
          </div>
        )}

        <Panel title="Settlement">
          <p className="text-ink-2">Settlement fee 1% (shown before you settle). Every evening at 21:30 unsettled takings are settled automatically.</p>
          <p className="mt-2">
            <Link href="/fees">All fees, limits and rules</Link>
          </p>
        </Panel>

        <Button
          variant="danger"
          className="justify-self-start"
          icon={<LogOut aria-hidden size={18} strokeWidth={1.75} />}
          onClick={async () => {
            await signOut();
            router.replace("/login");
          }}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}
