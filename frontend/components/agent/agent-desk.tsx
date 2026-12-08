"use client";

// The agent desk. The float is GET /api/v1/balance (read from the ledger). "Today" is a COUNT of the
// rows GET /api/v1/history?limit=50 returned for today; no money is added up here (AGENTS.md rule 1).

import { useMemo } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { date } from "@/frontend/lib/format";
import { ActivityRow, type HistoryRow } from "@/frontend/components/ui/activity-row";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { EmptyState, Money, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { useAutoRefresh } from "@/frontend/components/wallet/use-auto-refresh";

type Balance = { balance: number };
type History = { count: number; rows: HistoryRow[] };

const LIMIT = 50;

function plural(n: number, one: string, many: string, capped: boolean) {
  return `${n}${capped ? "+" : ""} ${n === 1 && !capped ? one : many}`;
}

export function AgentDesk() {
  const me = useMe();
  const balance = useApi<Balance>("/api/v1/balance");
  const history = useApi<History>("/api/v1/history", { limit: LIMIT });
  const loading = balance.loading || history.loading;

  const reloadBalance = balance.reload;
  const reloadHistory = history.reload;
  const reload = () => {
    reloadBalance();
    reloadHistory();
  };
  useAutoRefresh(reload);

  // Counts of posted rows from today (Bangladesh day). If all 50 returned rows are from today there
  // may be more, so the number is shown as "50+" rather than as an exact count.
  const today = useMemo(() => {
    const rows = history.data?.rows;
    if (!rows) return null;
    const key = date(new Date().toISOString());
    const mine = rows.filter((r) => date(r.occurred_at) === key);
    return {
      cashIns: mine.filter((r) => r.type === "cash_in" && r.status === "success").length,
      cashOuts: mine.filter((r) => r.type === "cash_out" && r.status === "success").length,
      capped: rows.length >= LIMIT && mine.length === rows.length,
    };
  }, [history.data]);

  return (
    <div className="max-w-3xl">
      <PageHeader
        kicker="HatPay · agent desk"
        title="Agent desk"
        actions={
          <>
            <LinkButton href="/agent/cash-in" icon={<Plus aria-hidden size={18} strokeWidth={1.75} />}>
              New cash-in
            </LinkButton>
            <Button variant="quiet" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
              Refresh
            </Button>
          </>
        }
      />
      <ErrorNotice error={balance.error ?? history.error} className="mb-4" />

      <div className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard dark label="Your e-float" value={balance.data ? <Money amount={balance.data.balance} className="text-white [&_small]:text-[#c9cff3]" /> : "…"} note="Read from the ledger" />
          <Panel>
            <p className="text-sm font-medium text-ink-3">Your agent code</p>
            <p className="stretch-semi text-2xl font-bold tracking-[0.03em] sm:text-3xl">{`A-${me.wallet_id}`}</p>
            <p className="mt-2 text-[13px] text-ink-3">Customers give this code for a cash-out.</p>
          </Panel>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard label="Cash-ins today" value={today ? plural(today.cashIns, "cash-in", "cash-ins", today.capped) : "…"} note="Money you gave to customers' wallets" />
          <StatCard label="Cash-outs today" value={today ? plural(today.cashOuts, "cash-out", "cash-outs", today.capped) : "…"} note="Customers who took cash at your desk" />
        </div>

        <Panel title="Recent" actions={<LinkButton href="/agent/history" variant="quiet" size="sm">See all</LinkButton>}>
          {!history.data && history.loading && <Loading label="Reading your desk" />}
          {history.data &&
            (history.data.rows.length === 0 ? (
              <EmptyState title="No cash-ins yet." action={<LinkButton href="/agent/cash-in">New cash-in</LinkButton>}>
                Start with a customer&apos;s wallet number and an amount.
              </EmptyState>
            ) : (
              <ul>
                {history.data.rows.slice(0, 8).map((row) => (
                  <ActivityRow key={row.txn_id} row={row} href={`/txn/${row.txn_id}`} />
                ))}
              </ul>
            ))}
        </Panel>
      </div>
    </div>
  );
}
