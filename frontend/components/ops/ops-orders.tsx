"use client";

// Every Store and Bazar order (GET /api/v1/ops/orders) with buyer and seller. The ops desk moves an
// order one step (POST …/advance), cancels it while no money has moved, or refunds it once money
// has moved (reason required). The server enforces every rule; buttons only show the likely ones.

import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { dateTime, orderStatus, tk } from "@/frontend/lib/format";
import type { Order } from "@/frontend/lib/shop-types";
import { PageHeader } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { Badge, OrderStatusBadge } from "@/frontend/components/ui/badge";
import { ConfirmDialog } from "@/frontend/components/ui/confirm";
import { TextArea } from "@/frontend/components/ui/field";
import { DataTable, Pager, Td, Th } from "@/frontend/components/ui/table";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { activeFilters, FilterForm, type FilterDef, type Filters } from "./filter-form";

type Row = Order & { buyer: { wallet_id: string; name: string } | null; seller: { seller_code: string; name: string } | null; commission: number; updated_at: string };

const STATUSES = ["pending_payment", "held", "placed", "paid", "packed", "out_for_delivery", "delivered", "cancelled", "refunded"];
const DEFS: FilterDef[] = [
  { key: "store", label: "Shop", kind: "select", options: [{ value: "shop", label: "Store" }, { value: "market", label: "Bazar" }] },
  { key: "status", label: "Status", kind: "select", options: STATUSES.map((s) => ({ value: s, label: orderStatus(s) })) },
  { key: "method", label: "Method", kind: "select", options: [{ value: "mfs", label: "MFS" }, { value: "hatpay", label: "HatPay wallet" }, { value: "cod", label: "Cash on delivery" }] },
];

const NEXT: Record<string, string> = { paid: "packed", placed: "packed", packed: "out_for_delivery", out_for_delivery: "delivered" };
const LIMIT = 50;

type Ask = { order: Row; kind: "cancel" | "refund" | "deliver" };

export function OpsOrders() {
  const [draft, setDraft] = useState<Filters>({});
  const [applied, setApplied] = useState<Filters>({});
  const [offset, setOffset] = useState(0);
  const { data, error, loading, reload } = useApi<{ total: number; rows: Row[] }>("/api/v1/ops/orders", { ...activeFilters(applied), limit: LIMIT, offset });
  const [busy, setBusy] = useState<number | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<{ id: number; error: ApiFailure } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function run(o: Row, kind: "advance" | "cancel" | "refund") {
    setBusy(o.order_id);
    setFailure(null);
    setDone(null);
    try {
      if (kind === "advance") {
        await api(`/api/v1/orders/${o.order_id}/advance`, { body: { to: NEXT[o.status] } });
        setDone(`Order ${o.order_id} is now ${orderStatus(NEXT[o.status]).toLowerCase()}.`);
      } else if (kind === "cancel") {
        await api(`/api/v1/orders/${o.order_id}/cancel`, { body: reason.trim() ? { reason: reason.trim() } : {} });
        setDone(`Order ${o.order_id} is cancelled; the stock went back.`);
      } else {
        await api(`/api/v1/orders/${o.order_id}/refund`, { body: { reason: reason.trim() } });
        setDone(`Order ${o.order_id} is refunded; the money went back ${o.method === "hatpay" ? "to the buyer's HatPay wallet" : "through the MFS"} and the stock went back.`);
      }
      reload();
    } catch (err) {
      setFailure({ id: o.order_id, error: asFailure(err) });
    } finally {
      setBusy(null);
      setAsk(null);
      setReason("");
    }
  }

  const canCancel = (o: Row) => o.status === "pending_payment" || (o.method === "cod" && ["placed", "packed", "out_for_delivery"].includes(o.status));
  const canRefund = (o: Row) => (o.method !== "cod" && ["paid", "packed", "out_for_delivery", "delivered"].includes(o.status)) || (o.method === "cod" && o.status === "delivered");

  return (
    <div>
      <PageHeader kicker="Ops desk" title="Orders" lead="Store and Bazar orders. Move one step at a time; cancel while no money has moved; refund once it has. Held orders are decided on the holds desk." />
      <FilterForm
        defs={DEFS}
        draft={draft}
        onDraft={setDraft}
        onApply={() => {
          setApplied(draft);
          setOffset(0);
        }}
        onClear={() => {
          setDraft({});
          setApplied({});
          setOffset(0);
        }}
        error={error?.status === 422 ? error : null}
      />
      <ErrorNotice error={error} className="mb-4" />
      {done && (
        <Notice tone="ok" className="mb-4">
          {done}
        </Notice>
      )}
      {failure && (
        <ErrorNotice error={failure.error} className="mb-4" />
      )}
      {loading && !data ? (
        <Loading label="Reading orders" />
      ) : data ? (
        <>
          <DataTable className={loading ? "opacity-60" : undefined}>
            <thead>
              <tr>
                <Th>Order</Th>
                <Th>Buyer → seller</Th>
                <Th>Status</Th>
                <Th num>Total</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((o) => (
                <tr key={o.order_id}>
                  <Td>
                    <Link href={`/orders/${o.order_id}`} className="font-semibold">
                      {o.order_id}
                    </Link>
                    <span className="block text-xs text-ink-3">
                      {o.store_name} · {dateTime(o.placed_at)}
                    </span>
                  </Td>
                  <Td>
                    {o.buyer?.name ?? "–"}
                    <span className="block text-xs text-ink-3">
                      {o.seller ? `${o.seller.name} (${o.seller.seller_code})` : "Hatbazar Store"} · {o.city}
                    </span>
                  </Td>
                  <Td>
                    <OrderStatusBadge status={o.status} />
                    {o.method === "cod" && (
                      <Badge tone="plain" className="ml-1">
                        COD
                      </Badge>
                    )}
                  </Td>
                  <Td num>{tk(o.total)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      {NEXT[o.status] && (
                        <Button
                          size="sm"
                          variant="quiet"
                          pending={busy === o.order_id}
                          // Delivered posts money (COD collected or escrow released): ask first.
                          onClick={() => (NEXT[o.status] === "delivered" ? setAsk({ order: o, kind: "deliver" }) : void run(o, "advance"))}
                        >
                          → {orderStatus(NEXT[o.status])}
                        </Button>
                      )}
                      {canCancel(o) && (
                        <Button size="sm" variant="danger" disabled={busy === o.order_id} onClick={() => setAsk({ order: o, kind: "cancel" })}>
                          Cancel
                        </Button>
                      )}
                      {canRefund(o) && (
                        <Button size="sm" variant="danger" disabled={busy === o.order_id} onClick={() => setAsk({ order: o, kind: "refund" })}>
                          Refund
                        </Button>
                      )}
                      {o.status === "held" && (
                        <Link href="/ops/holds" className="text-sm font-medium">
                          Decide on the holds desk
                        </Link>
                      )}
                    </div>
                    {failure?.id === o.order_id && <span className="mt-1 block text-xs text-chili">{failure.error.message}</span>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} pending={loading} />
        </>
      ) : null}

      <ConfirmDialog
        open={ask?.kind === "deliver"}
        title={`Mark order ${ask?.order.order_id ?? ""} delivered?`}
        confirmLabel="Mark delivered"
        pending={busy !== null}
        onConfirm={() => ask && void run(ask.order, "advance")}
        onCancel={() => setAsk(null)}
      >
        {ask?.order.store === "market"
          ? ask.order.method === "cod"
            ? "The courier's cash posts and the seller's share is owed to them."
            : "The money in escrow is released to the seller."
          : ask?.order.method === "cod"
            ? "The courier's cash posts to the Store."
            : "The order is closed as delivered."}{" "}
        This cannot be undone.
      </ConfirmDialog>
      <ConfirmDialog
        open={ask?.kind === "cancel"}
        title={`Cancel order ${ask?.order.order_id ?? ""}?`}
        confirmLabel="Cancel the order"
        danger
        pending={busy !== null}
        onConfirm={() => ask && void run(ask.order, "cancel")}
        onCancel={() => setAsk(null)}
      >
        <p>No money has moved yet; the stock goes back. This cannot be undone.</p>
        <TextArea className="mt-3" label="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} maxLength={200} />
      </ConfirmDialog>
      <ConfirmDialog
        open={ask?.kind === "refund"}
        title={`Refund order ${ask?.order.order_id ?? ""} (${ask ? tk(ask.order.total) : ""})?`}
        confirmLabel={reason.trim().length >= 5 ? "Refund the order" : "Give a reason first"}
        danger
        pending={busy !== null}
        onConfirm={() => {
          if (ask && reason.trim().length >= 5) void run(ask.order, "refund");
        }}
        onCancel={() => setAsk(null)}
      >
        <p>The reverse posts and the money goes back to the buyer {ask?.order.method === "hatpay" ? "in their HatPay wallet" : "through the MFS"}; the stock goes back. This cannot be undone.</p>
        <TextArea className="mt-3" label="Reason (required)" hint="5 to 200 characters, e.g. damaged in transit" value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} maxLength={200} />
      </ConfirmDialog>
    </div>
  );
}
