"use client";

// W3 Wallet home. The balance is GET /api/v1/balance (read from the ledger) and the recent list is
// GET /api/v1/history?limit=10. Nothing is added up here (AGENTS.md rule 1).

import Link from "next/link";
import { ArrowUpFromLine, QrCode, RefreshCw, Send } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { ActivityRow, type HistoryRow } from "@/frontend/components/ui/activity-row";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { EmptyState, Money, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { useAutoRefresh } from "./use-auto-refresh";

type Balance = { wallet_id: string; role: string; accounts: { code: string; balance: number }[]; balance: number; source: string };
type History = { count: number; rows: HistoryRow[] };

export function WalletHome() {
  const me = useMe();
  const balance = useApi<Balance>("/api/v1/balance");
  const history = useApi<History>("/api/v1/history", { limit: 10 });
  const loading = balance.loading || history.loading;

  const reloadBalance = balance.reload;
  const reloadHistory = history.reload;
  const reload = () => {
    reloadBalance();
    reloadHistory();
  };
  useAutoRefresh(reload);

  const first = me.name.split(" ")[0];

  return (
    <div className="max-w-3xl">
      <PageHeader
        kicker="HatPay"
        title={`Hello, ${first}`}
        actions={
          <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
            Refresh
          </Button>
        }
      />
      <ErrorNotice error={balance.error ?? history.error} className="mb-4" />

      <div className="grid gap-5">
        <StatCard dark label="Your balance" value={balance.data ? <Money amount={balance.data.balance} className="text-white [&_small]:text-[#c9cff3]" /> : "…"} note="Read from the ledger" />

        <div className="grid grid-cols-3 gap-3">
          <LinkButton href="/pay/send" icon={<Send aria-hidden size={18} strokeWidth={1.75} />}>
            Send
          </LinkButton>
          <LinkButton href="/pay/merchant" variant="quiet" icon={<QrCode aria-hidden size={18} strokeWidth={1.75} />}>
            Pay a shop
          </LinkButton>
          <LinkButton href="/pay/cash-out" variant="quiet" icon={<ArrowUpFromLine aria-hidden size={18} strokeWidth={1.75} />}>
            Cash-out
          </LinkButton>
        </div>

        <Panel
          title="Recent payments"
          actions={
            <Link href="/wallet/history" className="text-sm font-medium">
              See all
            </Link>
          }
        >
          {!history.data && history.loading && <Loading label="Reading your payments" />}
          {history.data &&
            (history.data.rows.length === 0 ? (
              <EmptyState title="No payments yet.">Ask an agent to cash in, then send money.</EmptyState>
            ) : (
              <ul>
                {history.data.rows.map((row) => (
                  <ActivityRow key={row.txn_id} row={row} href={`/txn/${row.txn_id}`} />
                ))}
              </ul>
            ))}
        </Panel>
      </div>
    </div>
  );
}
