"use client";

// B2: the seller desk (GET /api/v1/seller/desk). What is owed (the S- ledger balance), what waits
// in escrow until buyers confirm delivery, cash on delivery still to collect, and the work queue.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, Boxes, CircleDollarSign, Clock3, PackageCheck, Plus, RefreshCw, ShieldCheck, Truck, Wallet } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { tk } from "@/frontend/lib/format";
import { cn } from "@/frontend/lib/cn";
import { Money, Panel, StatCard } from "@/frontend/components/ui/layout";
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

const ICON = { "aria-hidden": true, size: 18, strokeWidth: 1.75 } as const;

export function SellerDesk() {
  const me = useMe();
  const { data: d, error, loading, reload } = useApi<SellerDeskData>("/api/v1/seller/desk");
  const n = (x: number | undefined) => (d ? (x ?? 0) : "–");

  return (
    <div className="grid gap-6">
      <section aria-labelledby="seller-title" className="flex flex-wrap items-start justify-between gap-5 rounded-card bg-neel-fill-deep p-6 text-white sm:p-8">
        <div className="min-w-0">
          <p className="mb-1 text-sm font-semibold text-[#c9cff3]">Group 4 · Bazar seller</p>
          <h1 id="seller-title" className="text-[2.6rem] font-bold sm:text-5xl">
            Welcome back, {me.name}
          </h1>
          <p className="mt-2 max-w-2xl text-white/85">Pack your orders, keep your listings up to date, and see what waits in escrow until buyers confirm delivery.</p>
          {d && (
            <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/30 px-3 py-1 text-[13px]">
              <ShieldCheck {...ICON} size={16} />
              Seller code <span className="stretch-semi font-semibold tracking-[0.04em] text-haldi">{d.seller_code}</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw {...ICON} size={16} />}>
            Refresh
          </Button>
          <LinkButton href="/seller/listings?add=1" variant="quiet" size="sm" icon={<Plus {...ICON} size={16} />}>
            Add a listing
          </LinkButton>
        </div>
      </section>

      <ErrorNotice error={error} />

      <section aria-labelledby="money-title" className="grid gap-3">
        <SectionHeading id="money-title" title="Your money" note="Read from your seller ledger" />
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            dark
            label={<IconLabel icon={<Wallet {...ICON} />}>Owed to you</IconLabel>}
            value={d ? <Money amount={d.money.owed_to_you} className="text-white [&_small]:text-[#c9cff3]" /> : <Skeleton className="h-9 w-28 bg-white/15" />}
            note="Released to you after delivery, read from the ledger (S-)"
          />
          <StatCard
            label={<IconLabel icon={<ShieldCheck {...ICON} />}>Waiting in escrow</IconLabel>}
            value={d ? <Money amount={d.money.waiting_in_escrow.your_share} /> : "–"}
            note={d ? `Your share of ${d.money.waiting_in_escrow.orders} paid order${d.money.waiting_in_escrow.orders === 1 ? "" : "s"} (buyers paid ${tk(d.money.waiting_in_escrow.buyers_paid)} with delivery)` : " "}
          />
          <StatCard
            label={<IconLabel icon={<Truck {...ICON} />}>Cash on delivery to collect</IconLabel>}
            value={d ? <Money amount={d.money.cod_to_collect.your_share} /> : "–"}
            note={d ? `Your share of ${d.money.cod_to_collect.orders} order${d.money.cod_to_collect.orders === 1 ? "" : "s"}, once the courier collects` : " "}
          />
        </div>
        {d && (
          <Notice tone="info" className="max-w-3xl">
            {d.money.note}
          </Notice>
        )}
      </section>

      <section aria-labelledby="work-title" className="grid gap-3">
        <SectionHeading id="work-title" title="Today's work" note="Pick a task to continue" />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Panel
            title={<IconLabel icon={<PackageCheck {...ICON} size={20} className="text-neel" />}>Orders</IconLabel>}
            actions={<PanelLink href="/seller/orders">All orders</PanelLink>}
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Count label="To pack" icon={<Boxes {...ICON} size={16} />} value={n(d?.orders.to_pack)} href="/seller/orders?status=paid" strong />
              <Count label="To send" icon={<Truck {...ICON} size={16} />} value={n(d?.orders.to_send)} href="/seller/orders?status=packed" strong />
              <Count label="Out for delivery" icon={<Truck {...ICON} size={16} />} value={n(d?.orders.out_for_delivery)} href="/seller/orders?status=out_for_delivery" />
              <Count label="Delivered" icon={<PackageCheck {...ICON} size={16} />} value={n(d?.orders.delivered)} href="/seller/orders?status=delivered" />
              <Count label="Waiting for payment" icon={<Clock3 {...ICON} size={16} />} value={n(d?.orders.waiting_for_payment)} href="/seller/orders?status=pending_payment" />
              <Count label="Refunded or cancelled" icon={<CircleDollarSign {...ICON} size={16} />} value={n(d?.orders.refunded_or_cancelled)} />
            </div>
            {d && d.orders.to_pack + d.orders.to_send > 0 && (
              <div className="mt-4 border-t border-line-soft pt-4">
                <LinkButton href="/seller/orders" size="sm" icon={<PackageCheck {...ICON} size={16} />}>
                  Pack and send
                </LinkButton>
              </div>
            )}
          </Panel>
          <Panel
            title={<IconLabel icon={<Boxes {...ICON} size={20} className="text-neel" />}>Listings</IconLabel>}
            actions={<PanelLink href="/seller/listings">Manage</PanelLink>}
          >
            <div className="grid grid-cols-3 gap-3">
              <Count label="On sale" icon={<Dot className="bg-leaf" />} value={n(d?.listings.on_sale)} />
              <Count label="Sold out" icon={<Dot className="bg-hold" />} value={n(d?.listings.sold_out)} />
              <Count label="Taken down" icon={<Dot className="bg-ink-3" />} value={n(d?.listings.taken_down)} />
            </div>
            <div className="mt-4 border-t border-line-soft pt-4">
              <LinkButton href="/seller/listings?add=1" variant="quiet" size="sm" icon={<Plus {...ICON} size={16} />}>
                Add a listing
              </LinkButton>
            </div>
          </Panel>
        </div>
      </section>
    </div>
  );
}

function SectionHeading({ id, title, note }: { id: string; title: string; note: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-[1.75rem] font-bold sm:text-3xl">
        {title}
      </h2>
      <p className="text-[13px] text-ink-3">{note}</p>
    </div>
  );
}

function IconLabel({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      {icon}
      {children}
    </span>
  );
}

function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-sm font-medium">
      {children}
      <ArrowUpRight {...ICON} size={15} />
    </Link>
  );
}

function Dot({ className }: { className: string }) {
  return <span aria-hidden className={cn("size-2 rounded-full", className)} />;
}

function Count({ label, icon, value, href, strong }: { label: string; icon?: ReactNode; value: number | string; href?: string; strong?: boolean }) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[13px] text-ink-3">
        {icon && <span className="shrink-0 text-neel">{icon}</span>}
        {label}
      </span>
      <span className={cn("stretch-narrow block text-3xl font-bold", strong && typeof value === "number" && value > 0 && "text-neel")}>{value}</span>
    </>
  );
  return href ? (
    <Link href={href} className="rounded-field border border-line-soft bg-paper px-3 py-2 text-ink no-underline hover:border-neel">
      {body}
    </Link>
  ) : (
    <div className="rounded-field border border-line-soft bg-paper px-3 py-2">{body}</div>
  );
}
