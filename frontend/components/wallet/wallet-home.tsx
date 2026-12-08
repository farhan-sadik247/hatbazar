"use client";

// W3: wallet home, as drawn in the design (frame W3). The balance is the loudest thing on the
// screen, with its source stated under it (GET /api/v1/balance, read from the ledger on every
// visit). Each action names its fee; the fee itself is shown again, from the quote, before the PIN.

import Link from "next/link";
import { ArrowUpFromLine, QrCode, RefreshCw, Send, ShoppingBag } from "lucide-react";
import { useCallback, type ReactNode } from "react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { ActivityRow, type HistoryRow } from "@/frontend/components/ui/activity-row";
import { EmptyState, Money } from "@/frontend/components/ui/layout";
import { LinkButton } from "@/frontend/components/ui/button";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";
import { useAutoRefresh } from "./use-auto-refresh";

const WALLET_TYPES = new Set(["send", "cash_in", "cash_out", "merchant_pay"]);

export type Balance = { wallet_id: string; role: string; accounts: { code: string; balance: number }[]; balance: number; source: string };
export type History = { count: number; rows: HistoryRow[] };

export function WalletHome() {
  const me = useMe();
  const balance = useApi<Balance>("/api/v1/balance");
  // Read a few more than shown: the home list keeps only rows that touched the wallet.
  const history = useApi<History>("/api/v1/history", { limit: 40 });
  const reloadBalance = balance.reload;
  const reloadHistory = history.reload;
  const reload = useCallback(() => {
    reloadBalance();
    reloadHistory();
  }, [reloadBalance, reloadHistory]);
  // Group 1: read again when the tab comes back into view, and every 15 s while it is visible.
  useAutoRefresh(reload);
  const firstName = me.name.split(/\s+/)[0];
  // Only the wallet's own payments (as in W3). Store and Bazar rows (checkouts, refunds, escrow) go
  // through Test MFS or cash on delivery, not the wallet; they stay in History.
  const recent = (history.data?.rows ?? []).filter((r) => WALLET_TYPES.has(r.type)).slice(0, 6);

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <p className="text-sm text-ink-3">Good to see you, {firstName}.</p>

      {/* The balance band: neel, with the haldi ring (DESIGN.md: haldi marks the one thing to look at). */}
      <section aria-label="Balance" className="relative overflow-hidden rounded-card bg-neel-fill px-5 py-[18px] text-white sm:px-6 sm:py-6">
        <span aria-hidden className="pointer-events-none absolute -right-9 -top-9 size-[130px] rounded-full border-[18px] border-haldi" />
        <p className="relative text-[13px] text-[#c9cff3]">HatPay balance</p>
        <div className="relative">
          {balance.data ? (
            <Money amount={balance.data.balance} className="text-[54px] text-white [&_small]:text-[#c9cff3]" />
          ) : (
            <Skeleton className="my-2 h-12 w-44 bg-white/15" />
          )}
        </div>
        <p className="relative mt-1.5 flex flex-wrap items-center gap-x-2 text-[13px] text-[#c9cff3]">
          {balance.loading ? "Reading from the ledger…" : "Read from the ledger just now"}
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1 rounded px-1 font-medium text-white underline-offset-2 hover:underline"
          >
            <RefreshCw aria-hidden size={13} strokeWidth={2} />
            Refresh
          </button>
        </p>
      </section>
      <ErrorNotice error={balance.error} />

      <nav aria-label="Payments" className="grid grid-cols-2 gap-2.5">
        <Action href="/pay/send" icon={<Send size={20} strokeWidth={1.75} />} label="Send money" note="Tk 5 fee" />
        <Action href="/pay/merchant" icon={<QrCode size={20} strokeWidth={1.75} />} label="Pay a shop" note="Free" />
        <Action href="/pay/cash-out" icon={<ArrowUpFromLine size={20} strokeWidth={1.75} />} label="Cash-out" note="1%, min Tk 10" />
        <Action href="/store" icon={<ShoppingBag size={20} strokeWidth={1.75} />} label="Shop" note="Store and Bazar" />
      </nav>

      <section aria-labelledby="recent-title" className="mt-1">
        <div className="mb-0.5 flex items-baseline justify-between">
          <h2 id="recent-title" className="font-sans text-base font-semibold [font-stretch:100%]">
            Recent
          </h2>
          <Link href="/wallet/history" className="text-sm">
            All history
          </Link>
        </div>
        <ErrorNotice error={history.error} />
        {history.loading && !history.data ? (
          <div className="grid gap-3 pt-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : recent.length > 0 ? (
          <ul>
            {recent.map((r) => (
              <ActivityRow key={r.txn_id} row={r} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No payments yet" action={<LinkButton href="/pay/send">Send money</LinkButton>}>
            Ask an agent for a cash-in, or send money to a friend.
          </EmptyState>
        )}
      </section>
    </div>
  );
}

function Action({ href, icon, label, note }: { href: string; icon: ReactNode; label: string; note: string }) {
  return (
    <Link href={href} className="flex h-[88px] flex-col justify-between rounded-[14px] border border-line bg-surface p-3 text-ink no-underline hover:border-neel">
      <span aria-hidden className="text-neel">
        {icon}
      </span>
      <span className="text-[15px] font-semibold leading-tight">
        {label}
        <small className="block text-xs font-normal text-ink-3">{note}</small>
      </span>
    </Link>
  );
}
