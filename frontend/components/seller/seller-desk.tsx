"use client";

// B2: the seller desk (GET /api/v1/seller/desk). What is owed (the S- ledger balance), what waits
// in escrow until buyers confirm delivery, cash on delivery still to collect, and the work queue.

import Link from "next/link";
import { PackageCheck, Plus, RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { tk } from "@/frontend/lib/format";
import { Money, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";

export type SellerDeskData = {
  seller_code: string;
  money: {
    owed_to_you: number;
    waiting_in_escrow: { orders: number; your_share: number; buyers_paid: number };
    cod_to_collect: { orders: number; your_share: number };
    note: string;
  };
  orders: { to_pack: number; to_send: number; out_for_delivery: number; delivered: number; refunded_or_cancelled: number; waiting_for_payment: number };
  listings: { on_sale: number; sold_out: number; taken_down: number };
};

export function SellerDesk() {
  const me = useMe();
  const { data: d, error, loading, reload } = useApi<SellerDeskData>("/api/v1/seller/desk");
  const n = (x: number | undefined) => (d ? (x ?? 0) : "–");

  return (
    <div className="grid gap-6">
      <PageHeader
        kicker="Group 4 · Bazar seller"
        title={me.name}
        lead={d ? `Seller code ${d.seller_code}. Buyers' money waits in escrow until they confirm delivery.` : undefined}
        actions={
          <>
            <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
              Refresh
            </Button>
            <LinkButton href="/seller/listings?add=1" size="sm" icon={<Plus aria-hidden size={16} strokeWidth={1.75} />}>
              Add a listing
            </LinkButton>
          </>
        }
      />
      <ErrorNotice error={error} />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          dark
          label="Owed to you"
          value={d ? <Money amount={d.money.owed_to_you} className="text-white [&_small]:text-[#c9cff3]" /> : <Skeleton className="h-9 w-28 bg-white/15" />}
          note="Released to you after delivery, read from the ledger (S-)"
        />
        <StatCard
          label="Waiting in escrow"
          value={d ? <Money amount={d.money.waiting_in_escrow.your_share} /> : "–"}
          note={d ? `Your share of ${d.money.waiting_in_escrow.orders} paid order${d.money.waiting_in_escrow.orders === 1 ? "" : "s"} (buyers paid ${tk(d.money.waiting_in_escrow.buyers_paid)} with delivery)` : " "}
        />
        <StatCard
          label="Cash on delivery to collect"
          value={d ? <Money amount={d.money.cod_to_collect.your_share} /> : "–"}
          note={d ? `Your share of ${d.money.cod_to_collect.orders} order${d.money.cod_to_collect.orders === 1 ? "" : "s"}, once the courier collects` : " "}
        />
      </div>
      {d && (
        <Notice tone="info" className="max-w-3xl">
          {d.money.note}
        </Notice>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Orders" actions={<Link href="/seller/orders" className="text-sm font-medium">All orders</Link>}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Count label="To pack" value={n(d?.orders.to_pack)} href="/seller/orders?status=paid" strong />
            <Count label="To send" value={n(d?.orders.to_send)} href="/seller/orders?status=packed" strong />
            <Count label="Out for delivery" value={n(d?.orders.out_for_delivery)} href="/seller/orders?status=out_for_delivery" />
            <Count label="Delivered" value={n(d?.orders.delivered)} href="/seller/orders?status=delivered" />
            <Count label="Waiting for payment" value={n(d?.orders.waiting_for_payment)} href="/seller/orders?status=pending_payment" />
            <Count label="Refunded or cancelled" value={n(d?.orders.refunded_or_cancelled)} />
          </div>
          {d && d.orders.to_pack + d.orders.to_send > 0 && (
            <div className="mt-4">
              <LinkButton href="/seller/orders" size="sm" icon={<PackageCheck aria-hidden size={16} strokeWidth={1.75} />}>
                Pack and send
              </LinkButton>
            </div>
          )}
        </Panel>
        <Panel title="Listings" actions={<Link href="/seller/listings" className="text-sm font-medium">Manage</Link>}>
          <div className="grid grid-cols-3 gap-3">
            <Count label="On sale" value={n(d?.listings.on_sale)} />
            <Count label="Sold out" value={n(d?.listings.sold_out)} />
            <Count label="Taken down" value={n(d?.listings.taken_down)} />
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Count({ label, value, href, strong }: { label: string; value: number | string; href?: string; strong?: boolean }) {
  const body = (
    <>
      <span className="block text-[13px] text-ink-3">{label}</span>
      <span className={`stretch-narrow block text-3xl font-bold ${strong && typeof value === "number" && value > 0 ? "text-neel" : ""}`}>{value}</span>
    </>
  );
  return href ? (
    <Link href={href} className="rounded-field border border-line-soft px-3 py-2 text-ink no-underline hover:border-neel">
      {body}
    </Link>
  ) : (
    <div className="rounded-field border border-line-soft px-3 py-2">{body}</div>
  );
}
