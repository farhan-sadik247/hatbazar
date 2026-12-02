"use client";

// S4 / B3: one order (GET /api/v1/orders/:id): status track, items, the charges the server
// recorded, payments, ledger transactions and the history. What the buyer can do depends on the
// state, and the server checks it again: pay (MFS or HatPay waiting), cancel (no money moved yet),
// "I received it" (Bazar, out for delivery: releases escrow to the seller).

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { useMe } from "@/frontend/lib/session";
import { dateTime, humanize, orderStatus, tk, txnType } from "@/frontend/lib/format";
import { STORE_PATH, methodLabel, type OrderDetail } from "@/frontend/lib/shop-types";
import { StatusTrack } from "@/frontend/components/ui/status-track";
import { FeeBox, type FeeLine } from "@/frontend/components/ui/fee-box";
import { PageHeader, Panel, TableWrap } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { OrderStatusBadge, RuleName, TxnStatusBadge } from "@/frontend/components/ui/badge";
import { ConfirmDialog } from "@/frontend/components/ui/confirm";
import { TextArea } from "@/frontend/components/ui/field";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

const TH = "border-b border-line bg-paper/50 px-3 py-2.5 text-left text-[12.5px] font-semibold whitespace-nowrap text-ink-3";
const TD = "border-b border-line-soft px-3 py-2.5 align-top";

export function OrderView() {
  const { id } = useParams<{ id: string }>();
  const placed = useSearchParams().get("placed");
  const router = useRouter();
  const me = useMe();
  const valid = /^\d+$/.test(id);
  const { data: o, error, loading, reload } = useApi<OrderDetail>(valid ? `/api/v1/orders/${id}` : null);
  const [ask, setAsk] = useState<"cancel" | "received" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"pay" | "cancel" | "received" | null>(null);
  const [actionError, setActionError] = useState<ApiFailure | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!valid) return <Notice tone="error">No such order.</Notice>;
  if (loading && !o) return <Loading label="Reading the order" />;
  if (!o) {
    return (
      <div className="max-w-xl">
        <PageHeader back={{ href: "/orders", label: "My orders" }} title={`Order ${id}`} />
        <ErrorNotice error={error} />
      </div>
    );
  }

  const isBuyer = me.role === "customer";
  const waitingPayment = o.method === "mfs" && o.status === "pending_payment";
  const waitingHatpay = o.method === "hatpay" && o.status === "pending_payment";
  const openPayment = o.payments.find((p) => p.status === "created");
  const canCancel = isBuyer && (o.status === "pending_payment" || (o.method === "cod" && o.status === "placed"));
  const canReceive = isBuyer && o.store === "market" && o.status === "out_for_delivery";

  async function payNow() {
    if (openPayment) {
      router.push(`/mock-pay/${openPayment.id}?order=${o!.order_id}`);
      return;
    }
    setBusy("pay");
    setActionError(null);
    try {
      const { data } = await api<{ payment: { payment_id: string } }>(`/api/v1/orders/${o!.order_id}/pay`, { method: "POST" });
      router.push(`/mock-pay/${data.payment.payment_id}?order=${o!.order_id}`);
    } catch (err) {
      setActionError(asFailure(err));
      setBusy(null);
    }
  }

  async function act(kind: "cancel" | "received") {
    setBusy(kind);
    setActionError(null);
    try {
      if (kind === "cancel") await api(`/api/v1/orders/${o!.order_id}/cancel`, { body: reason.trim() ? { reason: reason.trim() } : {} });
      else await api(`/api/v1/orders/${o!.order_id}/received`, { method: "POST" });
      setDone(kind === "cancel" ? "Order cancelled. Nothing was charged and the stock went back." : "Thank you. The order is delivered and the seller has been paid from escrow.");
      setAsk(null);
      setReason("");
      reload();
    } catch (err) {
      setActionError(asFailure(err));
      setAsk(null);
    } finally {
      setBusy(null);
    }
  }

  const charges: FeeLine[] = [
    { label: "Items", amount: o.subtotal },
    { label: `Delivery to ${o.city}`, amount: o.delivery },
    ...(o.method === "cod" ? [{ label: "Cash-on-delivery charge", amount: o.cod_fee }] : []),
  ];

  return (
    <div>
      <PageHeader
        back={{ href: isBuyer ? "/orders" : me.role === "seller" ? "/seller/orders" : "/ops/orders", label: isBuyer ? "My orders" : "Orders" }}
        kicker={`${o.store_name} · ${methodLabel(o.method)}`}
        title={`Order ${o.order_id}`}
        actions={<OrderStatusBadge status={o.status} />}
      />

      {placed === "1" && o.method === "cod" && o.status === "placed" && (
        <Notice tone="ok" className="mb-5 max-w-2xl">
          Order placed. Pay {tk(o.total)} to the courier on delivery.
        </Notice>
      )}
      {(placed === "held" || o.status === "held") && (
        <Notice tone="hold" title="Held for review" className="mb-5 max-w-2xl">
          {o.method === "cod" ? (
            <>
              A large cash-on-delivery order waits for the ops desk (rule <RuleName>high_cod</RuleName>). Nothing is charged.
            </>
          ) : (
            <>
              Several payment attempts close together, so the ops desk checks the payment first (rule <RuleName>checkout_velocity</RuleName>). Nothing is taken until it is released.
            </>
          )}
        </Notice>
      )}
      {waitingPayment && (
        <Notice tone="info" title="Waiting for payment" className="mb-5 max-w-2xl">
          Pay {tk(o.total)} on Test MFS. The order is paid only after the server checks the payment.
        </Notice>
      )}
      {waitingHatpay && (
        <Notice tone="info" title="Waiting for payment" className="mb-5 max-w-2xl">
          Pay {tk(o.total)} from your HatPay wallet. You see the total and your balance first, then confirm with your PIN.
        </Notice>
      )}
      {done && (
        <Notice tone="ok" className="mb-5 max-w-2xl">
          {done}
        </Notice>
      )}
      <ErrorNotice error={actionError} className="mb-5 max-w-2xl" />

      {(waitingPayment || waitingHatpay || canCancel || canReceive) && (
        <div className="mb-6 flex flex-wrap gap-2">
          {waitingPayment && isBuyer && (
            <Button onClick={() => void payNow()} pending={busy === "pay"}>
              {openPayment ? `Pay ${tk(o.total)} now` : `Pay ${tk(o.total)} again`}
            </Button>
          )}
          {waitingHatpay && isBuyer && <LinkButton href={`/orders/${o.order_id}/hatpay`}>Pay {tk(o.total)} from HatPay</LinkButton>}
          {canReceive && <Button onClick={() => setAsk("received")}>I received it</Button>}
          {canCancel && (
            <Button variant="danger" onClick={() => setAsk("cancel")}>
              Cancel the order
            </Button>
          )}
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="grid gap-6">
          {o.status !== "pending_payment" && o.status !== "held" && (
            <Panel title="Progress">
              <StatusTrack status={o.status} method={o.method} history={o.history} />
            </Panel>
          )}

          <Panel title="Items" flush>
            <ul>
              {o.items.map((i) => (
                <li key={i.product_id} className="flex justify-between gap-3 border-b border-line-soft px-5 py-3 last:border-b-0">
                  <Link href={`${STORE_PATH[o.store]}/p/${i.product_id}`} className="text-ink no-underline hover:underline">
                    {i.name} <span className="text-ink-3">× {i.qty}</span>
                  </Link>
                  <span className="stretch-semi font-semibold">{tk(i.line_total)}</span>
                </li>
              ))}
            </ul>
          </Panel>

          {o.transactions.length > 0 && (
            <section>
              <h2 className="mb-3 text-[19px] font-semibold">Ledger</h2>
              <TableWrap>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th className={TH}>Transaction</th>
                      <th className={TH}>Type</th>
                      <th className={TH}>Status</th>
                      <th className={`${TH} text-right`}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {o.transactions.map((t) => (
                      <tr key={t.txn_id}>
                        <td className={TD}>
                          <Link href={`/txn/${t.txn_id}`} className="stretch-semi font-semibold tracking-[0.04em]">
                            {t.txn_id}
                          </Link>
                          <span className="block text-xs text-ink-3">{dateTime(t.at)}</span>
                        </td>
                        <td className={TD}>
                          {txnType(t.type)}
                          {t.rule && (
                            <span className="block text-xs">
                              <RuleName>{t.rule}</RuleName>
                            </span>
                          )}
                        </td>
                        <td className={TD}>
                          <TxnStatusBadge status={t.status} />
                        </td>
                        <td className={`${TD} stretch-semi text-right font-semibold`}>{tk(t.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </section>
          )}

          <Panel title="History">
            <ol className="grid gap-3">
              {o.history.map((h, i) => (
                <li key={i} className="border-l-2 border-line pl-3">
                  <p className="text-sm font-semibold">{orderStatus(h.status)}</p>
                  <p className="text-[13px] text-ink-3">
                    {dateTime(h.at)}
                    {h.actor ? ` · ${h.actor}` : ""}
                  </p>
                  {h.note && <p className="mt-0.5 text-[13px] text-ink-2">{h.note}</p>}
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="grid gap-4">
          <FeeBox lines={charges} total={o.total} footer={`Recorded by the server when the order was placed, ${dateTime(o.placed_at)}.`} />
          <Panel title="Delivery">
            <p className="text-[15px]">{o.address}</p>
            <p className="text-sm text-ink-3">{o.city}</p>
          </Panel>
          {o.payments.length > 0 && (
            <Panel title="Payments on Test MFS">
              <ul className="grid gap-2.5 text-sm">
                {o.payments.map((p) => (
                  <li key={p.id}>
                    <p className="flex justify-between gap-2">
                      <span className="stretch-semi font-semibold tracking-[0.04em]">{p.id}</span>
                      <span>{humanize(p.status)}</span>
                    </p>
                    <p className="text-[13px] text-ink-3">
                      {tk(p.amount)}
                      {p.approved_amount !== null && p.approved_amount !== p.amount ? `, approved ${tk(p.approved_amount)}` : ""}
                      {p.captured_at ? " · checked by the server" : ""}
                      {p.reason ? ` · ${p.reason}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={ask === "cancel"}
        title={`Cancel order ${o.order_id}?`}
        confirmLabel="Cancel the order"
        danger
        pending={busy === "cancel"}
        onConfirm={() => void act("cancel")}
        onCancel={() => setAsk(null)}
      >
        <p>No money has moved yet, so nothing is charged and the stock goes back. This cannot be undone.</p>
        <TextArea className="mt-3" label="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} maxLength={200} />
      </ConfirmDialog>
      <ConfirmDialog
        open={ask === "received"}
        title="Did you receive the order?"
        confirmLabel="I received it"
        pending={busy === "received"}
        onConfirm={() => void act("received")}
        onCancel={() => setAsk(null)}
      >
        The money waiting in escrow goes to the seller now. Press this only when the goods are in your hands. This cannot be undone.
      </ConfirmDialog>
    </div>
  );
}
