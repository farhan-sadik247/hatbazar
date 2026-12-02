"use client";

// Every transaction on the site (GET /api/v1/ops/transactions), newest first, with both parties.
// Filters and paging go to the server; open a row for its ledger lines and audit trail.

import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/frontend/lib/hooks";
import { dateTime, humanize, tk, txnType } from "@/frontend/lib/format";
import { CITIES } from "@/frontend/lib/constants";
import { PageHeader } from "@/frontend/components/ui/layout";
import { RuleName, TxnStatusBadge } from "@/frontend/components/ui/badge";
import { DataTable, Pager, Td, Th } from "@/frontend/components/ui/table";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { activeFilters, FilterForm, type FilterDef, type Filters } from "./filter-form";

type Party = { wallet_id: string; name: string; role: string } | null;
type Row = {
  txn_id: string;
  occurred_at: string;
  product_line: string;
  type: string;
  from: Party;
  to: Party;
  amount: number;
  fee: number;
  delivery: number;
  status: string;
  rule: string | null;
  reason: string | null;
  channel: string;
  method: string | null;
  city: string;
  merchant_code: string | null;
  order_id: number | null;
};

const opt = (xs: readonly string[]) => xs.map((x) => ({ value: x, label: humanize(x) }));

const DEFS: FilterDef[] = [
  { key: "status", label: "Status", kind: "select", options: [{ value: "success", label: "Posted" }, { value: "held", label: "Held" }, { value: "failed", label: "Refused" }] },
  { key: "product_line", label: "Product line", kind: "select", options: opt(["wallet", "merchant", "shop", "market"]) },
  { key: "txn_type", label: "Type", kind: "text", placeholder: "cash_out" },
  { key: "rule", label: "Rule", kind: "text", placeholder: "velocity" },
  { key: "city", label: "City", kind: "select", options: CITIES.map((c) => ({ value: c, label: c })) },
  { key: "channel", label: "Channel", kind: "select", options: opt(["app", "web", "agent", "qr"]) },
  { key: "method", label: "Method", kind: "select", options: [{ value: "mfs", label: "MFS" }, { value: "hatpay", label: "HatPay wallet" }, { value: "cod", label: "Cash on delivery" }] },
  { key: "wallet", label: "Wallet id", kind: "text", placeholder: "01711000001" },
  { key: "from", label: "From day", kind: "date" },
  { key: "to", label: "To day", kind: "date" },
];

const LIMIT = 50;

export function TransactionsView() {
  const [draft, setDraft] = useState<Filters>({});
  const [applied, setApplied] = useState<Filters>({});
  const [offset, setOffset] = useState(0);
  const { data, error, loading } = useApi<{ total: number; limit: number; offset: number; rows: Row[] }>("/api/v1/ops/transactions", { ...activeFilters(applied), limit: LIMIT, offset });

  return (
    <div>
      <PageHeader kicker="Ops desk" title="Transactions" lead="Every payment, settlement, checkout and refund on the site, newest first. Agents' float rows are included here." />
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
      {loading && !data ? (
        <Loading label="Reading transactions" />
      ) : data ? (
        <>
          <DataTable className={loading ? "opacity-60" : undefined}>
            <thead>
              <tr>
                <Th>Transaction</Th>
                <Th>Type</Th>
                <Th>From → to</Th>
                <Th num>Amount</Th>
                <Th num>Fee</Th>
                <Th>Status</Th>
                <Th>Where</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.txn_id}>
                  <Td>
                    <Link href={`/txn/${r.txn_id}`} className="stretch-semi font-semibold tracking-[0.04em]">
                      {r.txn_id}
                    </Link>
                    <span className="block text-xs text-ink-3">{dateTime(r.occurred_at)}</span>
                  </Td>
                  <Td>
                    {txnType(r.type)}
                    <span className="block text-xs text-ink-3">
                      {humanize(r.product_line)}
                      {r.order_id ? (
                        <>
                          {" "}
                          · <Link href={`/orders/${r.order_id}`}>order {r.order_id}</Link>
                        </>
                      ) : null}
                    </span>
                  </Td>
                  <Td>
                    {r.from?.name ?? "–"} → {r.to?.name ?? "–"}
                    <span className="block text-xs text-ink-3">
                      {r.from?.wallet_id ?? ""} → {r.merchant_code ?? r.to?.wallet_id ?? ""}
                    </span>
                  </Td>
                  <Td num>{tk(r.amount)}</Td>
                  <Td num>{r.fee ? tk(r.fee) : ""}</Td>
                  <Td>
                    <TxnStatusBadge status={r.status} />
                    {r.rule && (
                      <span className="block text-xs">
                        <RuleName>{r.rule}</RuleName>
                      </span>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {humanize(r.channel)}
                    {r.method ? ` · ${r.method.toUpperCase()}` : ""}
                    <span className="block text-xs text-ink-3">{r.city}</span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} pending={loading} />
        </>
      ) : null}
    </div>
  );
}
