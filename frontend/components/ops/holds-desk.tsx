"use client";

// O1: the holds desk (GET /api/v1/ops/holds). Each held payment names its rule and why, both
// parties, and the ledger lines that would post if released. Release posts them (balances are
// checked again; 409 cannot_release keeps it held); reject posts nothing. Both ask first.

import { useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { dateTime, humanize, tk, txnType, walletId } from "@/frontend/lib/format";
import { EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { RuleName } from "@/frontend/components/ui/badge";
import { ConfirmDialog } from "@/frontend/components/ui/confirm";
import { TextArea } from "@/frontend/components/ui/field";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { notifyHoldsChanged } from "./ops-nav";

type Party = { wallet_id: string; name: string } | null;
type Hold = {
  txn_id: string;
  held_at: string;
  product_line: string;
  type: string;
  from: Party;
  to: Party;
  amount: number;
  fee: number;
  channel: string;
  city: string;
  rule: string | null;
  order_id: number | null;
  why: string | null;
  entries_if_released: { account: string; debit: number; credit: number }[];
};

export function HoldsDesk() {
  const { data, error, loading, reload } = useApi<{ count: number; holds: Hold[] }>("/api/v1/ops/holds");
  const [ask, setAsk] = useState<{ hold: Hold; kind: "release" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ id: string; error: ApiFailure } | null>(null);
  const [decided, setDecided] = useState<{ id: string; kind: "release" | "reject" } | null>(null);

  async function decide() {
    if (!ask) return;
    const { hold, kind } = ask;
    setPending(true);
    setFailure(null);
    try {
      await api(`/api/v1/ops/holds/${hold.txn_id}/${kind}`, { body: kind === "reject" && note.trim() ? { note: note.trim() } : {} });
      setDecided({ id: hold.txn_id, kind });
      notifyHoldsChanged();
      reload();
    } catch (err) {
      setFailure({ id: hold.txn_id, error: asFailure(err) });
    } finally {
      setPending(false);
      setAsk(null);
      setNote("");
    }
  }

  return (
    <div className="max-w-4xl">
      <PageHeader
        kicker="Ops desk"
        title="Holds"
        lead="Payments a rule held for review, oldest first. Nothing has moved for any of them yet."
        actions={
          <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
            Refresh
          </Button>
        }
      />
      <ErrorNotice error={error} className="mb-4" />
      {decided && (
        <Notice tone="ok" className="mb-4">
          {decided.kind === "release" ? "Released: the entries posted." : "Rejected: nothing posted."} <Link href={`/txn/${decided.id}`}>Open {decided.id}</Link>
        </Notice>
      )}

      {loading && !data ? (
        <Loading label="Reading the holds" />
      ) : data && data.holds.length ? (
        <ul className="grid gap-4">
          {data.holds.map((h) => (
            <li key={h.txn_id}>
              <Panel>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-semibold">
                      {txnType(h.type)} · {tk(h.amount)}
                      {h.fee > 0 && <span className="font-normal text-ink-3"> + fee {tk(h.fee)}</span>}
                    </p>
                    <p className="text-[13px] text-ink-3">
                      Held {dateTime(h.held_at)} · {humanize(h.product_line)} · {humanize(h.channel)}, {h.city} ·{" "}
                      <Link href={`/txn/${h.txn_id}`} className="stretch-semi tracking-[0.04em]">
                        {h.txn_id}
                      </Link>
                      {h.order_id && (
                        <>
                          {" "}
                          · <Link href={`/orders/${h.order_id}`}>Order {h.order_id}</Link>
                        </>
                      )}
                    </p>
                  </div>
                  {h.rule && (
                    <span className="rounded-full bg-hold-wash px-3 py-1 text-sm">
                      <RuleName>{h.rule}</RuleName>
                    </span>
                  )}
                </div>

                {h.why && <p className="mt-3 rounded-field bg-hold-wash px-3 py-2 text-sm text-hold">{h.why}</p>}

                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                    <dt className="text-ink-3">From</dt>
                    <dd>{h.from ? `${h.from.name} · ${walletId(h.from.wallet_id)}` : "–"}</dd>
                    <dt className="text-ink-3">To</dt>
                    <dd>{h.to ? `${h.to.name} · ${walletId(h.to.wallet_id)}` : "–"}</dd>
                  </dl>
                  {h.entries_if_released.length > 0 ? (
                    <table className="w-full border-collapse text-[13px]">
                      <caption className="mb-1 text-left text-xs font-semibold text-ink-3">If released, these post:</caption>
                      <tbody>
                        {h.entries_if_released.map((e, i) => (
                          <tr key={i}>
                            <td className="stretch-semi border-b border-dashed border-line py-1">{e.account}</td>
                            <td className="border-b border-dashed border-line py-1 text-right">{e.debit ? `Dr ${tk(e.debit)}` : ""}</td>
                            <td className="border-b border-dashed border-line py-1 text-right">{e.credit ? `Cr ${tk(e.credit)}` : ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-[13px] text-ink-3">No ledger lines post on release (cash on delivery posts when the courier collects).</p>
                  )}
                </div>

                {failure?.id === h.txn_id && <ErrorNotice error={failure.error} className="mt-3" />}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line-soft pt-3">
                  <Button size="sm" onClick={() => setAsk({ hold: h, kind: "release" })}>
                    Release
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setAsk({ hold: h, kind: "reject" })}>
                    Reject
                  </Button>
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No held payments">When a rule holds a payment, it waits here for a decision.</EmptyState>
      )}

      <ConfirmDialog
        open={ask?.kind === "release"}
        title={`Release ${ask?.hold.txn_id ?? ""}?`}
        confirmLabel="Release and post"
        pending={pending}
        onConfirm={() => void decide()}
        onCancel={() => setAsk(null)}
      >
        The stored ledger lines post now and the payment becomes a success. Balances are checked again first. This cannot be undone.
      </ConfirmDialog>
      <ConfirmDialog
        open={ask?.kind === "reject"}
        title={`Reject ${ask?.hold.txn_id ?? ""}?`}
        confirmLabel="Reject, post nothing"
        danger
        pending={pending}
        onConfirm={() => void decide()}
        onCancel={() => setAsk(null)}
      >
        <p>Nothing posts and the payment is refused{ask?.hold.order_id ? "; the order is cancelled and its stock goes back" : ""}. This cannot be undone.</p>
        <TextArea className="mt-3" label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} maxLength={200} />
      </ConfirmDialog>
    </div>
  );
}
