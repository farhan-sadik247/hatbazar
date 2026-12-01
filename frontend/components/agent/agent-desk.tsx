"use client";

// Agent desk (Group 1): the agent's float, read from the ledger, and recent cash-ins and cash-outs.
// Cash-in uses the same quote → confirm flow as every payment.

import Link from "next/link";
import { ArrowDownToLine, RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { ActivityRow } from "@/frontend/components/ui/activity-row";
import { EmptyState, Money, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";
import type { Balance, History } from "@/frontend/components/wallet/wallet-home";

export function AgentDesk() {
  const me = useMe();
  const balance = useApi<Balance>("/api/v1/balance");
  const history = useApi<History>("/api/v1/history", { limit: 50 });
  const rows = history.data?.rows ?? [];
  const cashIns = rows.filter((r) => r.type === "cash_in" && r.status === "success").length;
  const cashOuts = rows.filter((r) => r.type === "cash_out" && r.status === "success").length;

  return (
    <div className="grid gap-6">
      <PageHeader
        kicker="Group 1 · Agent desk"
        title={me.name}
        lead={`Agent code A-${me.wallet_id}. Customers give this code for a cash-out.`}
        actions={
          <>
            <Button variant="quiet" size="sm" onClick={() => { balance.reload(); history.reload(); }} pending={balance.loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
              Refresh
            </Button>
            <LinkButton href="/agent/cash-in" size="sm" icon={<ArrowDownToLine aria-hidden size={16} strokeWidth={1.75} />}>
              New cash-in
            </LinkButton>
          </>
        }
      />
      <ErrorNotice error={balance.error} />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          dark
          label="Float"
          value={balance.data ? <Money amount={balance.data.balance} className="text-white [&_small]:text-[#c9cff3]" /> : <Skeleton className="h-9 w-32 bg-white/15" />}
          note="E-money you can give out as cash-in, read from the ledger"
        />
        <StatCard label="Cash-ins" value={history.data ? cashIns : "–"} note="In the last 50 payments" />
        <StatCard label="Cash-outs" value={history.data ? cashOuts : "–"} note="In the last 50 payments" />
      </div>
      <Panel title="Recent" actions={<Link href="/agent/history" className="text-sm font-medium">See all</Link>}>
        <ErrorNotice error={history.error} />
        {history.loading && !history.data ? (
          <Skeleton className="h-24" />
        ) : rows.length ? (
          <ul>
            {rows.slice(0, 10).map((r) => (
              <ActivityRow key={r.txn_id} row={r} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No cash-ins yet" action={<LinkButton href="/agent/cash-in">New cash-in</LinkButton>}>
            Take a customer&apos;s cash and put it in their wallet.
          </EmptyState>
        )}
      </Panel>
    </div>
  );
}
