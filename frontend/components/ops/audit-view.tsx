"use client";

// The append-only audit log (GET /api/v1/ops/audit), newest first, searchable.

import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/frontend/lib/hooks";
import { dateTime, humanize } from "@/frontend/lib/format";
import { PageHeader } from "@/frontend/components/ui/layout";
import { RuleName } from "@/frontend/components/ui/badge";
import { DataTable, Pager, Td, Th } from "@/frontend/components/ui/table";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { activeFilters, FilterForm, type FilterDef, type Filters } from "./filter-form";

type Row = { id: number; at: string; actor: string | null; action: string; txn_id: string | null; order_id: number | null; rule: string | null; detail: string | null };

const DEFS: FilterDef[] = [
  { key: "actor", label: "Actor", kind: "text", placeholder: "01711000001 or seed" },
  { key: "action", label: "Action", kind: "text", placeholder: "hold_placed" },
  { key: "txn_id", label: "Transaction id", kind: "text", placeholder: "9KX2A7QP" },
  { key: "order_id", label: "Order", kind: "text", placeholder: "50502" },
  { key: "rule", label: "Rule", kind: "text", placeholder: "velocity" },
  { key: "q", label: "Text in the detail", kind: "text" },
  { key: "from", label: "From day", kind: "date" },
  { key: "to", label: "To day", kind: "date" },
];

const LIMIT = 50;

export function AuditView() {
  const [draft, setDraft] = useState<Filters>({});
  const [applied, setApplied] = useState<Filters>({});
  const [offset, setOffset] = useState(0);
  const { data, error, loading } = useApi<{ total: number; rows: Row[] }>("/api/v1/ops/audit", { ...activeFilters(applied), limit: LIMIT, offset });

  return (
    <div>
      <PageHeader kicker="Ops desk" title="Audit log" lead="Every attempt, outcome, hold, decision, sign-in and KYC view. Lines are only ever added, never changed." />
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
        <Loading label="Reading the audit log" />
      ) : data ? (
        <>
          <DataTable className={loading ? "opacity-60" : undefined}>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Actor</Th>
                <Th>Action</Th>
                <Th>About</Th>
                <Th>Detail</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap">{dateTime(r.at)}</Td>
                  <Td className="stretch-semi">{r.actor ?? "–"}</Td>
                  <Td>
                    {humanize(r.action)}
                    {r.rule && (
                      <span className="block text-xs">
                        <RuleName>{r.rule}</RuleName>
                      </span>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {r.txn_id && (
                      <Link href={`/txn/${r.txn_id}`} className="stretch-semi block tracking-[0.04em]">
                        {r.txn_id}
                      </Link>
                    )}
                    {r.order_id && <Link href={`/orders/${r.order_id}`}>Order {r.order_id}</Link>}
                  </Td>
                  <Td className="max-w-md text-ink-2">{r.detail}</Td>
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
