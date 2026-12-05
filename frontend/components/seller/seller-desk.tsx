"use client";

// Group 4 seller dashboard. Uses the live seller desk endpoint and existing order/listing routes.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, Boxes, CircleDollarSign, Clock3, PackageCheck, Plus, RefreshCw, ShieldCheck, Truck, Wallet } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { useMe } from "@/frontend/lib/session";
import { tk } from "@/frontend/lib/format";
import { Money, Panel } from "@/frontend/components/ui/layout";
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
    <div className="g4-seller-dashboard">
      <section className="g4-seller-hero">
        <div className="g4-seller-hero-copy">
          <span className="g4-eyebrow"><span className="g4-live-dot" /> GROUP 04 · SELLER WORKSPACE</span>
          <h1>Welcome back,<br /><span>{me.name}</span></h1>
          <p>Keep your shop moving. Track orders, manage your listings and see how your Bazar earnings are progressing.</p>
          {d && <div className="g4-seller-code"><ShieldCheck size={16} aria-hidden /> Verified seller workspace <b>{d.seller_code}</b></div>}
        </div>
        <div className="g4-seller-hero-actions">
          <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} />}>Refresh data</Button>
          <LinkButton href="/seller/listings?add=1" size="sm" icon={<Plus aria-hidden size={17} />}>Add a listing</LinkButton>
        </div>
        <div className="g4-seller-hero-graphic" aria-hidden="true">
          <div className="g4-seller-orbit g4-seller-orbit-a" />
          <div className="g4-seller-orbit g4-seller-orbit-b" />
          <div className="g4-seller-hero-icon"><Wallet size={45} strokeWidth={1.35} /></div>
          <span className="g4-seller-float g4-seller-float-one"><PackageCheck size={17} /> Orders</span>
          <span className="g4-seller-float g4-seller-float-two"><CircleDollarSign size={17} /> Escrow</span>
        </div>
      </section>

      <ErrorNotice error={error} />

      <div className="g4-seller-section-heading">
        <div><p className="g4-section-kicker">YOUR MONEY</p><h2>Balance overview</h2></div>
        <span>Live figures from your seller ledger</span>
      </div>

      <div className="g4-seller-metrics">
        <Metric
          icon={<Wallet size={20} />}
          label="Owed to you"
          value={d ? <Money amount={d.money.owed_to_you} className="text-white [&_small]:text-white/70" /> : <Skeleton className="h-9 w-28 bg-white/15" />}
          note="Released after delivery confirmation"
          featured
        />
        <Metric
          icon={<ShieldCheck size={20} />}
          label="Waiting in escrow"
          value={d ? <Money amount={d.money.waiting_in_escrow.your_share} /> : "–"}
          note={d ? `${d.money.waiting_in_escrow.orders} paid order${d.money.waiting_in_escrow.orders === 1 ? "" : "s"} · buyers paid ${tk(d.money.waiting_in_escrow.buyers_paid)}` : "Awaiting live data"}
        />
        <Metric
          icon={<Truck size={20} />}
          label="COD to collect"
          value={d ? <Money amount={d.money.cod_to_collect.your_share} /> : "–"}
          note={d ? `${d.money.cod_to_collect.orders} cash-on-delivery order${d.money.cod_to_collect.orders === 1 ? "" : "s"}` : "Awaiting live data"}
        />
      </div>

      {d && <Notice tone="info" className="g4-escrow-note"><ShieldCheck size={17} aria-hidden /> {d.money.note}</Notice>}

      <div className="g4-seller-section-heading g4-work-heading">
        <div><p className="g4-section-kicker">RUN YOUR BUSINESS</p><h2>Today's workspace</h2></div>
        <span>Choose a task to continue</span>
      </div>

      <div className="g4-seller-work-grid">
        <Panel title={<span className="g4-panel-title"><PackageCheck size={19} /> Order workflow</span>} actions={<Link href="/seller/orders" className="g4-panel-link">View all <ArrowUpRight size={15} /></Link>} className="g4-seller-panel">
          <div className="g4-order-count-grid">
            <Count label="To pack" value={n(d?.orders.to_pack)} href="/seller/orders?status=paid" strong icon={<Boxes size={17} />} />
            <Count label="To send" value={n(d?.orders.to_send)} href="/seller/orders?status=packed" strong icon={<Truck size={17} />} />
            <Count label="Out for delivery" value={n(d?.orders.out_for_delivery)} href="/seller/orders?status=out_for_delivery" icon={<Truck size={17} />} />
            <Count label="Delivered" value={n(d?.orders.delivered)} href="/seller/orders?status=delivered" icon={<PackageCheck size={17} />} />
            <Count label="Waiting for payment" value={n(d?.orders.waiting_for_payment)} href="/seller/orders?status=pending_payment" icon={<Clock3 size={17} />} />
            <Count label="Refunded / cancelled" value={n(d?.orders.refunded_or_cancelled)} icon={<CircleDollarSign size={17} />} />
          </div>
          {d && d.orders.to_pack + d.orders.to_send > 0 && <div className="g4-panel-footer"><LinkButton href="/seller/orders" size="sm" icon={<PackageCheck size={16} />}>Pack and send orders</LinkButton></div>}
        </Panel>

        <Panel title={<span className="g4-panel-title"><Boxes size={19} /> Product listings</span>} actions={<Link href="/seller/listings" className="g4-panel-link">Manage <ArrowUpRight size={15} /></Link>} className="g4-seller-panel">
          <div className="g4-listing-count-grid">
            <Count label="On sale" value={n(d?.listings.on_sale)} icon={<span className="g4-count-dot g4-dot-green" />} />
            <Count label="Sold out" value={n(d?.listings.sold_out)} icon={<span className="g4-count-dot g4-dot-amber" />} />
            <Count label="Taken down" value={n(d?.listings.taken_down)} icon={<span className="g4-count-dot g4-dot-muted" />} />
          </div>
          <div className="g4-panel-footer"><LinkButton href="/seller/listings?add=1" size="sm" icon={<Plus size={16} />}>Create a product listing</LinkButton></div>
        </Panel>
      </div>
    </div>
  );
}

function Metric({ icon, label, value, note, featured = false }: { icon: ReactNode; label: string; value: ReactNode; note: string; featured?: boolean }) {
  return (
    <section className={`g4-metric-card${featured ? " g4-metric-featured" : ""}`}>
      <div className="g4-metric-top"><span className="g4-metric-icon">{icon}</span><span>{label}</span></div>
      <div className="g4-metric-value">{value}</div>
      <p>{note}</p>
    </section>
  );
}

function Count({ label, value, href, strong, icon }: { label: string; value: number | string; href?: string; strong?: boolean; icon?: React.ReactNode }) {
  const body = (
    <>
      <span className="g4-count-top">{icon}<span>{label}</span></span>
      <span className={`g4-count-value ${strong && typeof value === "number" && value > 0 ? "g4-count-priority" : ""}`}>{value}</span>
    </>
  );
  return href ? (
    <Link href={href} className="g4-count-card">{body}</Link>
  ) : (
    <div className="g4-count-card">{body}</div>
  );
}
