"use client";

// W3: wallet home. The balance is read from the ledger on every visit (GET /api/v1/balance).

import Link from "next/link";
import { ArrowUpRight, Banknote, QrCode, RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { ActivityRow, type HistoryRow } from "@/frontend/components/ui/activity-row";
import { EmptyState, Money, Panel } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";

export type Balance = { wallet_id: string; role: string; accounts: { code: string; balance: number }[]; balance: number; source: string };
export type History = { count: number; rows: HistoryRow[] };

export function WalletHome() {
  const me = useMe();
  const balance = useApi<Balance>("/api/v1/balance");
  const history = useApi<History>("/api/v1/history", { limit: 10 });

  return (
    <div className="grid gap-6">
      <section className="rounded-card bg-ink p-6 text-white sm:p-8">
        <p className="text-sm text-[#c9cff3]">
          {me.name} · {me.tier === "full" ? "Full tier" : "Basic tier"}
        </p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#c9cff3]">Balance</p>
            {balance.data ? (
              <Money amount={balance.data.balance} className="text-6xl text-white [&_small]:text-[#c9cff3]" />
            ) : (
              <Skeleton className="mt-2 h-14 w-48 bg-white/15" />
            )}
            <p className="mt-2 text-[13px] text-[#c9cff3]">{balance.loading ? "Reading from the ledger…" : "Read from the ledger just now"}</p>
          </div>
          <Button variant="quiet" size="sm" onClick={() => { balance.reload(); history.reload(); }} pending={balance.loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
            Refresh
          </Button>
        </div>
        <ErrorNotice error={balance.error} className="mt-4" />
      </section>

      <nav aria-label="Payments" className="grid grid-cols-3 gap-3">
        <Action href="/pay/send" icon={<ArrowUpRight size={22} strokeWidth={1.75} />} label="Send money" note="Tk 5 fee" />
        <Action href="/pay/merchant" icon={<QrCode size={22} strokeWidth={1.75} />} label="Pay a shop" note="Free" />
        <Action href="/pay/cash-out" icon={<Banknote size={22} strokeWidth={1.75} />} label="Cash-out" note="1%, min Tk 10" />
      </nav>

      <Panel title="Recent payments" actions={<Link href="/wallet/history" className="text-sm font-medium">See all</Link>}>
        <ErrorNotice error={history.error} />
        {history.loading && !history.data ? (
          <div className="grid gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : history.data && history.data.rows.length > 0 ? (
          <ul>
            {history.data.rows.map((r) => (
              <ActivityRow key={r.txn_id} row={r} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No payments yet" action={<LinkButton href="/pay/send">Send money</LinkButton>}>
            Ask an agent for a cash-in, or send money to a friend.
          </EmptyState>
        )}
      </Panel>
    </div>
  );
}

function Action({ href, icon, label, note }: { href: string; icon: React.ReactNode; label: string; note: string }) {
  return (
    <Link href={href} className="flex flex-col items-start gap-2 rounded-[18px] border border-line bg-surface p-4 text-ink no-underline hover:border-neel">
      <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-neel-wash text-neel">
        {icon}
      </span>
      <span className="text-[15px] font-semibold leading-tight">{label}</span>
      <span className="text-xs text-ink-3">{note}</span>
    </Link>
  );
}
