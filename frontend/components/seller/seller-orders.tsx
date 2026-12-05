"use client";

// The seller's orders (GET /api/v1/seller/orders): items, where to deliver, the buyer's shortened
// name, item total, commission and the seller's share, all as the server returns them. The seller
// moves an order one step at a time (POST /api/v1/orders/:id/advance): packed, then out for
// delivery. Only the buyer (or the ops desk) can mark it delivered, which releases escrow.

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PackageCheck, Truck } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { dateTime, orderStatus, tk } from "@/frontend/lib/format";
import { Chip, EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { Badge, OrderStatusBadge } from "@/frontend/components/ui/badge";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type SellerOrder = {
  order_id: number;
  status: string;
  your_next_step: string | null;
  method: "mfs" | "cod" | "hatpay";
  buyer: string | null;
  deliver_to: { city: string; address: string };
  items: { product_id: number; name: string; price: number; qty: number }[];
  item_total: number;
  commission: number;
  your_share: number;
  buyer_paid: number;
  placed_at: string;
  updated_at: string;
};

const FILTERS = [
  { key: null, label: "All" },
  { key: "paid", label: "To pack (paid)" },
  { key: "placed", label: "To pack (COD)" },
  { key: "packed", label: "To send" },
  { key: "out_for_delivery", label: "Out for delivery" },
  { key: "delivered", label: "Delivered" },
  { key: "pending_payment", label: "Waiting for payment" },
] as const;

// Bazar MFS or HatPay money sits in escrow while the order is paid, packed or out for delivery.
const ESCROW_HELD = new Set(["paid", "packed", "out_for_delivery"]);

function paidLabel(method: string, status: string): string {
  if (method === "cod") return "Cash on delivery";
  const via = method === "hatpay" ? "HatPay" : "MFS";
  if (status === "pending_payment") return `${via}, not paid yet`;
  return ESCROW_HELD.has(status) ? `Paid by ${via}, in escrow` : `Paid by ${via}`;
}

const NEXT_LABEL: Record<string, { label: string; icon: typeof Truck }> = {
  packed: { label: "Mark packed", icon: PackageCheck },
  out_for_delivery: { label: "Hand to the courier", icon: Truck },
};

export function SellerOrders() {
  const initial = useSearchParams().get("status");
  const [status, setStatus] = useState<string | null>(FILTERS.some((f) => f.key === initial) ? initial : null);
  const { data, error, loading, reload } = useApi<{ count: number; rows: SellerOrder[] }>("/api/v1/seller/orders", { status });
  const [busy, setBusy] = useState<number | null>(null);
  const [actionError, setActionError] = useState<{ id: number; failure: ApiFailure } | null>(null);
  const [moved, setMoved] = useState<string | null>(null);

  async function advance(o: SellerOrder) {
    if (!o.your_next_step || !NEXT_LABEL[o.your_next_step]) return;
    setBusy(o.order_id);
    setActionError(null);
    setMoved(null);
    try {
      await api(`/api/v1/orders/${o.order_id}/advance`, { body: { to: o.your_next_step } });
      setMoved(`Order ${o.order_id} is now ${orderStatus(o.your_next_step).toLowerCase()}.`);
      reload();
    } catch (err) {
      setActionError({ id: o.order_id, failure: asFailure(err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="g4-seller-page g4-orders-page">
      <PageHeader kicker="Bazar seller" title="Orders" lead="Pack an order, then hand it to the courier. The buyer confirms delivery, and only then is your share released from escrow." />
      <div className="g4-order-filters" role="group" aria-label="Filter orders">
        {FILTERS.map((f) => (
          <Chip key={f.label} on={status === f.key} onClick={() => setStatus(f.key)}>
            {f.label}
          </Chip>
        ))}
      </div>
      <ErrorNotice error={error} className="mb-4" />
      {moved && (
        <Notice tone="ok" className="mb-4">
          {moved}
        </Notice>
      )}

      {loading && !data ? (
        <Loading label="Reading your orders" />
      ) : data && data.rows.length ? (
        <ul className="grid gap-4">
          {data.rows.map((o) => {
            const next = o.your_next_step ? NEXT_LABEL[o.your_next_step] : undefined;
            const failure = actionError?.id === o.order_id ? actionError.failure : null;
            return (
              <li key={o.order_id}>
                <Panel className="g4-order-card">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <Link href={`/orders/${o.order_id}`} className="text-lg font-semibold text-ink no-underline hover:underline">
                        Order {o.order_id}
                      </Link>
                      <p className="text-[13px] text-ink-3">
                        {dateTime(o.placed_at)} · {o.buyer ?? "A buyer"} · {paidLabel(o.method, o.status)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {o.method === "cod" && <Badge tone="plain">COD</Badge>}
                      <OrderStatusBadge status={o.status} />
                    </div>
                  </div>

                  <div className="mt-3 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
                    <div>
                      <ul className="grid gap-1 text-[15px]">
                        {o.items.map((i) => (
                          <li key={i.product_id} className="flex justify-between gap-3">
                            <span>
                              {i.name} <span className="text-ink-3">× {i.qty}</span>
                            </span>
                            <span className="stretch-semi text-ink-2">{tk(i.price)} each</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 text-sm text-ink-2">
                        <span className="font-semibold text-ink">Deliver to:</span> {o.deliver_to.address}, {o.deliver_to.city}
                      </p>
                    </div>
                    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-field bg-paper px-4 py-3 text-sm">
                      <dt>Item total</dt>
                      <dd className="stretch-semi text-right">{tk(o.item_total)}</dd>
                      <dt>Commission</dt>
                      <dd className="stretch-semi text-right">−{tk(o.commission)}</dd>
                      <dt className="font-semibold">Your share</dt>
                      <dd className="stretch-semi text-right font-bold">{tk(o.your_share)}</dd>
                      <dt className="text-ink-3">Buyer paid</dt>
                      <dd className="stretch-semi text-right text-ink-3">{tk(o.buyer_paid)}</dd>
                    </dl>
                  </div>

                  {failure && <ErrorNotice error={failure} className="mt-3" />}
                  {(next || o.your_next_step) && (
                    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line-soft pt-3">
                      {next ? (
                        <Button size="sm" pending={busy === o.order_id} onClick={() => void advance(o)} icon={<next.icon aria-hidden size={16} strokeWidth={1.75} />}>
                          {next.label}
                        </Button>
                      ) : (
                        <p className="text-sm text-ink-2">Next: {o.your_next_step}.</p>
                      )}
                    </div>
                  )}
                </Panel>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title={status ? "No orders here" : "No orders yet"}>{status ? "Nothing matches this filter." : "When a buyer orders one of your listings, it appears here."}</EmptyState>
      )}
    </div>
  );
}
