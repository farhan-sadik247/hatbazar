"use client";

// Q3: the shop's day (GET /api/v1/merchant/today). Takings count successful payments only;
// held ones are listed but never reach the takings until the ops desk releases them.

import Link from "next/link";
import { QrCode, RefreshCw, Wallet } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { dateTime, tk } from "@/frontend/lib/format";
import { EmptyState, Money, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { RuleName, TxnStatusBadge } from "@/frontend/components/ui/badge";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";
import { cn } from "@/frontend/lib/cn";

export type MerchantToday = {
  merchant_code: string;
  today: { since: string; payments: number; takings: number; held: number };
  balances: { unsettled: number; settled: number; source: string };
  last_settlement: { txn_id: string; amount: number; fee: number; at: string } | null;
  recent: { txn_id: string; amount: number; status: string; rule: string | null; from: string | null; channel: string; occurred_at: string }[];
};

export function MerchantTodayView() {
  const me = useMe();
  const { data, error, loading, reload } = useApi<MerchantToday>("/api/v1/merchant/today");

  return (
    <div className="grid gap-6">
      <PageHeader
        kicker="Group 2 · HatPay QR"
        title={me.name}
        lead={data ? `Shop code ${data.merchant_code}. Customers pay with no fee.` : "Today's takings, read from the ledger."}
        actions={
          <>
            <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
              Refresh
            </Button>
            <LinkButton href="/merchant/qr" variant="quiet" size="sm" icon={<QrCode aria-hidden size={16} strokeWidth={1.75} />}>
              Show QR
            </LinkButton>
            <LinkButton href="/merchant/settle" size="sm" icon={<Wallet aria-hidden size={16} strokeWidth={1.75} />}>
              Settle now
            </LinkButton>
          </>
        }
      />
      <ErrorNotice error={error} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          dark
          label="Takings today"
          value={data ? <Money amount={data.today.takings} className="text-white [&_small]:text-[#c9cff3]" /> : <Skeleton className="h-9 w-28 bg-white/15" />}
          note={data ? `${data.today.payments} payment${data.today.payments === 1 ? "" : "s"} since 00:00` : " "}
        />
        <StatCard label="Held today" value={data ? data.today.held : "–"} note="Not in takings until the ops desk releases them" />
        <StatCard label="Unsettled" value={data ? <Money amount={data.balances.unsettled} /> : "–"} note="Waiting for settlement (MU-)" />
        <StatCard label="Settled" value={data ? <Money amount={data.balances.settled} /> : "–"} note="Already settled (MS-)" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <Panel title="Recent payments" actions={<Link href="/merchant/history" className="text-sm font-medium">See all</Link>}>
          {loading && !data ? (
            <Skeleton className="h-32" />
          ) : data && data.recent.length ? (
            <ul>
              {data.recent.map((r) => {
                const held = r.status === "held";
                const failed = r.status === "failed";
                return (
                  <li key={r.txn_id} className="flex items-center gap-3 border-b border-line-soft py-[11px] last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <Link href={`/txn/${r.txn_id}`} className="block truncate text-[15px] font-semibold text-ink no-underline hover:underline">
                        {r.from ?? "A customer"}
                      </Link>
                      <span className="text-xs text-ink-3">
                        {dateTime(r.occurred_at)} · <span className="stretch-semi tracking-[0.04em]">{r.txn_id}</span>
                        {r.rule && (
                          <>
                            {" "}
                            · <RuleName>{r.rule}</RuleName>
                          </>
                        )}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className={cn("stretch-semi block font-semibold", held || failed ? "text-ink-3" : "text-leaf")}>{held || failed ? tk(r.amount) : `+${tk(r.amount)}`}</span>
                      {(held || failed) && <TxnStatusBadge status={r.status} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No payments yet" action={<LinkButton href="/merchant/qr">Show the QR</LinkButton>}>
              Show your QR at the counter. Payments appear here as they come in.
            </EmptyState>
          )}
        </Panel>

        <Panel title="Last settlement">
          {data?.last_settlement ? (
            <div>
              <p className="stretch-narrow text-3xl font-bold">{tk(data.last_settlement.amount)}</p>
              <p className="mt-1 text-sm text-ink-2">
                Fee {tk(data.last_settlement.fee)} · {dateTime(data.last_settlement.at)}
              </p>
              <Link href={`/txn/${data.last_settlement.txn_id}`} className="mt-2 inline-block text-sm font-medium">
                Ledger slip {data.last_settlement.txn_id}
              </Link>
            </div>
          ) : (
            <p className="text-ink-3">{data ? "No settlement yet." : "…"}</p>
          )}
          <p className="mt-4 border-t border-line-soft pt-3 text-[13px] text-ink-3">
            Unsettled takings also settle by themselves every evening at 21:30, with the same fee.
          </p>
        </Panel>
      </div>
    </div>
  );
}
