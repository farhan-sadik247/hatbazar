"use client";

// O2: dashboard preview. Read from the written export (/export/transactions.csv), the same file
// Looker Studio uses, and summarised here the way a dashboard would: counts and sums over the
// export's rows. Nothing here decides money; it only reads what the server already recorded.
//
// Charts follow the dataviz rules: single-series horizontal bars (<= 24px, 4px rounded end), a text
// label and value on every bar (haldi is below 3:1 against white, so colour never carries the
// meaning alone), a hover title on every mark, and a hidden table for the volume-by-day columns.

import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { asFailure, type ApiFailure } from "@/frontend/lib/api";
import { parseCsv } from "@/frontend/lib/csv";
import { fetchText } from "@/frontend/lib/download";
import { humanize, tk, txnType } from "@/frontend/lib/format";
import { Chip, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { cn } from "@/frontend/lib/cn";

type Row = {
  occurred_at: string;
  product_line: string;
  city: string;
  channel: string;
  method: string;
  txn_type: string;
  amount: number;
  fee: number;
  status: string;
  rule: string;
  order_id: string;
  order_status: string;
};

const LINES = [
  { key: null, label: "All" },
  { key: "wallet", label: "Wallet" },
  { key: "merchant", label: "Merchant QR" },
  { key: "shop", label: "Store" },
  { key: "market", label: "Bazar" },
] as const;

function toRows(csv: string): Row[] {
  const [head = [], ...rest] = parseCsv(csv);
  const at = (name: string) => head.indexOf(name);
  const i = {
    occurred_at: at("occurred_at"),
    product_line: at("product_line"),
    city: at("city"),
    channel: at("channel"),
    method: at("method"),
    txn_type: at("txn_type"),
    amount: at("amount_tk"),
    fee: at("fee_tk"),
    status: at("status"),
    rule: at("rule_name"),
    order_id: at("order_id"),
    order_status: at("order_status"),
  };
  return rest
    .filter((r) => r.length >= head.length)
    .map((r) => ({
      occurred_at: r[i.occurred_at],
      product_line: r[i.product_line],
      city: r[i.city],
      channel: r[i.channel],
      method: r[i.method],
      txn_type: r[i.txn_type],
      amount: Number(r[i.amount]) || 0,
      fee: Number(r[i.fee]) || 0,
      status: r[i.status],
      rule: r[i.rule],
      order_id: r[i.order_id] ?? "",
      order_status: r[i.order_status] ?? "",
    }));
}

const ORDER_WORD: Record<string, string> = {
  pending_payment: "waiting for payment",
  placed: "placed",
  paid: "paid",
  held: "held",
  packed: "packed",
  refunded: "refunded",
  cancelled: "cancelled",
};

/** Shop orders (Store and Bazar) by where delivery stands, each order counted once by its current status. */
function deliveryBars(rows: Row[]) {
  const status = new Map<string, string>();
  for (const r of rows) if (r.order_id && r.order_status) status.set(r.order_id, r.order_status);
  const tally = new Map<string, number>();
  for (const s of status.values()) tally.set(s, (tally.get(s) ?? 0) + 1);
  const count = (s: string) => tally.get(s) ?? 0;
  const others = [...tally.entries()].filter(([s]) => s !== "delivered" && s !== "out_for_delivery").sort((a, b) => b[1] - a[1]);
  const othersTotal = others.reduce((n, [, v]) => n + v, 0);
  const breakdown = others.map(([s, n]) => `${n} ${ORDER_WORD[s] ?? humanize(s)}`).join(", ");
  return {
    orders: status.size,
    breakdown,
    bars: [
      { label: "Delivered", value: count("delivered") },
      { label: "Out for delivery", value: count("out_for_delivery") },
      {
        label: "Others",
        value: othersTotal,
        title: `Others: ${breakdown || "none"}`,
      },
    ],
  };
}

/** Count (or sum) rows by a key, largest first. */
function groupBy(rows: Row[], key: (r: Row) => string, value: (r: Row) => number = () => 1) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    m.set(k, (m.get(k) ?? 0) + value(r));
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : "–");

export function OpsDashboard() {
  const [all, setAll] = useState<Row[] | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [line, setLine] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetchText("/export/transactions.csv")
      .then((csv) => live && setAll(toRows(csv)))
      .catch((err) => live && setError(asFailure(err)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [tick]);

  const d = useMemo(() => {
    if (!all) return null;
    const rows = line ? all.filter((r) => r.product_line === line) : all;
    const posted = rows.filter((r) => r.status === "success");
    const held = rows.filter((r) => r.status === "held");
    const days = groupBy(rows, (r) => r.occurred_at.slice(0, 10), (r) => (r.status === "success" ? r.amount : 0)).sort((a, b) => a[0].localeCompare(b[0]));
    const methods = groupBy(rows, (r) => r.method).map(([m, n]) => {
      const ok = rows.filter((r) => r.method === m && r.status === "success").length;
      return { label: m === "cod" ? "Cash on delivery" : m === "mfs" ? "MFS" : m === "hatpay" ? "HatPay wallet" : humanize(m), rate: n ? ok / n : 0, ok, n };
    });
    return {
      rows,
      fee: posted.reduce((s, r) => s + r.fee, 0),
      funnel: [
        { label: "Started", value: rows.length },
        { label: "Not refused", value: rows.filter((r) => r.status !== "failed").length },
        { label: "Posted", value: posted.length },
        { label: "Held", value: held.length, warn: true },
      ],
      posted: posted.length,
      held: held.length,
      days,
      rules: groupBy(rows, (r) => r.rule),
      methods,
      fees: groupBy(posted, (r) => r.txn_type, (r) => r.fee).filter(([, v]) => v !== 0),
      cities: groupBy(rows, (r) => r.city),
      channels: groupBy(rows, (r) => r.channel),
      delivery: deliveryBars(rows),
    };
  }, [all, line]);

  return (
    <div className="grid gap-6">
      <PageHeader
        kicker="Ops desk"
        title="Dashboard preview"
        lead="Read from the written export, the same file Looker Studio uses."
        actions={
          <Button
            variant="quiet"
            size="sm"
            pending={loading}
            onClick={() => {
              setLoading(true);
              setError(null);
              setTick((t) => t + 1);
            }}
            icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}
          >
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Product line">
        {LINES.map((l) => (
          <Chip key={l.label} on={line === l.key} onClick={() => setLine(l.key)}>
            {l.label}
          </Chip>
        ))}
      </div>

      <ErrorNotice error={error} />
      {!d ? (
        loading ? (
          <Loading label="Reading the export" />
        ) : null
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Transactions" value={d.rows.length.toLocaleString("en-IN")} note="Rows in the export" />
            <StatCard label="Payment success" value={pct(d.posted, d.rows.length)} note="Posted, of every row" />
            <StatCard label="Fee revenue" value={<span className="stretch-narrow">{tk(d.fee)}</span>} note="Sum of fee_tk on posted rows" />
            <StatCard dark label="Held by fraud rules" value={d.held} note="Waiting on the holds desk" />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Funnel">
              <Bars items={d.funnel.map((f) => ({ label: f.label, value: f.value, text: f.value.toLocaleString("en-IN"), warn: f.warn }))} />
            </Panel>
            <Panel title="Orders by delivery">
              {d.delivery.orders ? (
                <>
                  <Bars items={d.delivery.bars.map((b) => ({ label: b.label, value: b.value, text: b.value.toLocaleString("en-IN"), title: b.title }))} />
                  <p className="mt-3 text-[13px] text-ink-3">
                    {d.delivery.orders.toLocaleString("en-IN")} {line === "shop" ? "Store" : line === "market" ? "Bazar" : "Store and Bazar"} orders, each counted once by its status now.
                    {d.delivery.breakdown && ` Others: ${d.delivery.breakdown}.`}
                  </p>
                </>
              ) : (
                <Empty />
              )}
            </Panel>
            <Panel title="Volume by day">
              <DayColumns days={d.days} />
            </Panel>
            <Panel title="Held or blocked, by rule">
              {d.rules.length ? <Bars mono items={d.rules.map(([r, n]) => ({ label: r, value: n, text: String(n), warn: true }))} /> : <Empty />}
            </Panel>
            <Panel title="Success rate by method">
              <Bars max={1} items={d.methods.map((m) => ({ label: m.label, value: m.rate, text: pct(m.ok, m.n), title: `${m.ok} of ${m.n} posted` }))} />
            </Panel>
            <Panel title="Fee revenue by type">
              {d.fees.length ? <Bars items={d.fees.map(([t, v]) => ({ label: t === "cod_collected" ? "COD collected" : txnType(t), value: Math.max(v, 0), text: tk(v), title: `${txnType(t)}: ${tk(v)}` }))} /> : <Empty />}
            </Panel>
            <Panel title="By city and channel">
              <Bars items={d.cities.map(([c, n]) => ({ label: c, value: n, text: n.toLocaleString("en-IN") }))} />
              <div className="my-3 border-t border-line-soft" />
              <Bars items={d.channels.map(([c, n]) => ({ label: humanize(c), value: n, text: n.toLocaleString("en-IN"), warn: true }))} />
            </Panel>
          </div>
          <p className="text-[13px] text-ink-3">Haldi marks holds and rule hits, and sets channels apart from cities; everything else is neel. Every bar carries its label and value; hover a column in Volume by day for its total.</p>
        </>
      )}
    </div>
  );
}

function Empty() {
  return <p className="text-sm text-ink-3">Nothing in this view.</p>;
}

/** Horizontal bars: label, bar from a shared baseline, value at the tip (text tokens, never the bar colour). */
function Bars({ items, max, mono }: { items: { label: string; value: number; text: string; warn?: boolean; title?: string }[]; max?: number; mono?: boolean }) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="grid gap-2">
      {items.map((i) => (
        <li key={i.label} className="grid grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-3 text-sm" title={i.title ?? `${i.label}: ${i.text}`}>
          <span className={cn("truncate text-ink-2", mono && "stretch-semi font-semibold")}>{i.label}</span>
          <span className="h-4 w-full">
            <span
              aria-hidden
              className={cn("block h-full rounded-r-[4px]", i.warn ? "bg-haldi" : "bg-neel")}
              style={{ width: `${Math.max(i.value > 0 ? 2 : 0, (i.value / top) * 100)}%` }}
            />
          </span>
          <span className="stretch-semi text-right font-semibold text-ink">{i.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Columns for posted Tk per day, first and last day labelled, every column with a hover title; a hidden table carries all values. */
function DayColumns({ days }: { days: [string, number][] }) {
  if (!days.length) return <Empty />;
  const top = Math.max(1, ...days.map(([, v]) => v));
  const label = (iso: string) => new Date(`${iso}T00:00:00+06:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
  return (
    <figure>
      <div className="flex h-36 items-end gap-[2px] border-b border-line" aria-hidden>
        {days.map(([day, v]) => (
          <span key={day} className="flex h-full flex-1 items-end" title={`${label(day)}: ${tk(v)} posted`}>
            <span className="block w-full max-w-6 rounded-t-[4px] bg-neel" style={{ height: `${Math.max(v > 0 ? 2 : 0, (v / top) * 100)}%` }} />
          </span>
        ))}
      </div>
      <figcaption className="mt-1 flex justify-between text-xs text-ink-3">
        <span>{label(days[0][0])}</span>
        <span>Tk posted per day</span>
        <span>{label(days[days.length - 1][0])}</span>
      </figcaption>
      <table className="sr-only">
        <caption>Tk posted per day</caption>
        <tbody>
          {days.map(([day, v]) => (
            <tr key={day}>
              <th scope="row">{label(day)}</th>
              <td>{tk(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
