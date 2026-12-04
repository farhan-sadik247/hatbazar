"use client";

// Q3 Today: what the shop took today, from GET /api/v1/merchant/today. Every number is the
// server's; nothing here adds up `recent` (AGENTS.md rule 1).

import { useEffect } from "react";
import Link from "next/link";
import { QrCode, RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { dateTime, time, tk } from "@/frontend/lib/format";
import { cn } from "@/frontend/lib/cn";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { EmptyState, Money, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { RuleName, TxnStatusBadge } from "@/frontend/components/ui/badge";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type Recent = { txn_id: string; amount: number; status: string; rule: string | null; from: string | null; channel: string; occurred_at: string };

export type MerchantToday = {
  merchant_code: string;
  today: { since: string; payments: number; takings: number; held: number };
  balances: { unsettled: number; settled: number };
  last_settlement: { txn_id: string; amount: number; fee: number; at: string } | null;
  recent: Recent[];
};

const POLL_MS = 15_000;

export function MerchantToday() {
  const me = useMe();
  const { data, error, loading, reload } = useApi<MerchantToday>("/api/v1/merchant/today");

  // Reload when the tab comes back into view, and every 15 s while it is visible.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, POLL_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [reload]);

  return (
    <div>
      <PageHeader
        kicker="HatPay QR · merchant desk"
        title="Today"
        actions={
          <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
            Refresh
          </Button>
        }
      />
      <ErrorNotice error={error} className="mb-4" />
      {!data && loading && <Loading label="Reading today's takings" />}

      {data && (
        <div className="grid gap-5">
          {/* The phone sits on the counter: the code must read from across it. */}
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-lg font-semibold">{me.name}</p>
                <p className="stretch-semi text-3xl font-bold tracking-[0.03em] sm:text-4xl">{data.merchant_code}</p>
                <p className="text-sm text-ink-3">Your shop code. Customers type it or scan your QR.</p>
              </div>
              <LinkButton href="/merchant/qr" icon={<QrCode aria-hidden size={18} strokeWidth={1.75} />}>
                Show QR
              </LinkButton>
            </div>
          </Panel>

          <div className="grid gap-4 sm:grid-cols-2">
            <StatCard dark label="Takings today" value={<Money amount={data.today.takings} className="text-white [&_small]:text-[#c9cff3]" />} note={`${data.today.payments} payment${data.today.payments === 1 ? "" : "s"} today`} />
            <StatCard label="Held today" value={data.today.held} note="Held payments are not in your takings until the ops desk releases them." />
            <div className="grid gap-3">
              <StatCard label="Unsettled" value={<Money amount={data.balances.unsettled} />} note="Waiting for settlement" />
              <LinkButton href="/merchant/settle" variant="quiet" size="sm" className="justify-self-start">
                Settle now
              </LinkButton>
            </div>
            <StatCard label="Settled" value={<Money amount={data.balances.settled} />} note="Your settled balance" />
          </div>

          <Panel title="Last settlement">
            {data.last_settlement ? (
              <p>
                <Link href={`/txn/${data.last_settlement.txn_id}`} className="font-semibold">
                  {tk(data.last_settlement.amount)} settled
                </Link>{" "}
                <span className="text-ink-2">
                  fee {tk(data.last_settlement.fee)}, {dateTime(data.last_settlement.at)}
                </span>
              </p>
            ) : (
              <p className="text-ink-2">No settlement yet.</p>
            )}
          </Panel>

          <Panel title="Recent payments">
            {data.recent.length === 0 ? (
              <EmptyState title="No payments yet.">Show your QR to a customer.</EmptyState>
            ) : (
              <ul>
                {data.recent.map((r) => (
                  <RecentRow key={r.txn_id} row={r} />
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}

function RecentRow({ row }: { row: Recent }) {
  const ok = row.status === "success";
  return (
    <li className="flex items-center gap-3 border-b border-line-soft py-[11px] last:border-b-0">
      <div className="min-w-0 flex-1">
        <Link href={`/txn/${row.txn_id}`} className="block truncate text-[15px] font-semibold text-ink no-underline hover:underline">
          {row.from ?? "A customer"}
        </Link>
        <span className="text-xs text-ink-3">
          {time(row.occurred_at)} · <span className="stretch-semi tracking-[0.04em]">{row.txn_id}</span>
          {row.rule && (
            <>
              {" "}
              · <RuleName>{row.rule}</RuleName>
            </>
          )}
        </span>
      </div>
      <div className="text-right">
        {/* Only a posted payment reached the takings, so only it gets a "+". */}
        <span className={cn("stretch-semi block text-base font-semibold", ok ? "text-leaf" : "text-ink-3")}>{ok ? `+${tk(row.amount)}` : tk(row.amount)}</span>
        <TxnStatusBadge status={row.status} />
      </div>
    </li>
  );
}
