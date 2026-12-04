"use client";

// The shop's history: payments in (merchant_pay) and settlements, from GET /api/v1/history.

import { useState } from "react";
import { useApi } from "@/frontend/lib/hooks";
import { ActivityRow, type HistoryRow } from "@/frontend/components/ui/activity-row";
import { Button } from "@/frontend/components/ui/button";
import { Chip, EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type History = { count: number; rows: HistoryRow[] };

const STEP = 50;
const MAX = 200;

// Chips only filter rows already loaded; nothing is fetched or counted here.
const FILTERS: { label: string; empty: string; keep: (r: HistoryRow) => boolean }[] = [
  { label: "All", empty: "No payments yet.", keep: () => true },
  { label: "Payments", empty: "No payments in", keep: (r) => r.type === "merchant_pay" },
  { label: "Settlements", empty: "No settlements in", keep: (r) => r.type === "settlement" },
  { label: "Held", empty: "No held payments in", keep: (r) => r.status === "held" },
];

export function MerchantHistory() {
  const [limit, setLimit] = useState(STEP);
  const [filter, setFilter] = useState(0);
  const { data, error, loading } = useApi<History>("/api/v1/history", { limit });

  const rows = data?.rows.filter(FILTERS[filter].keep) ?? [];
  const more = data !== null && data.rows.length >= limit && limit < MAX;

  return (
    <div className="max-w-3xl">
      <PageHeader kicker="HatPay QR · merchant desk" title="History" lead="Payments into your shop and your settlements. Open one to see its ledger slip." />
      <ErrorNotice error={error} className="mb-4" />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Show">
        {FILTERS.map((f, i) => (
          <Chip key={f.label} on={filter === i} onClick={() => setFilter(i)}>
            {f.label}
          </Chip>
        ))}
      </div>

      {!data && loading && <Loading label="Reading your history" />}
      {data &&
        (data.rows.length === 0 ? (
          <EmptyState title="No payments yet.">Show your QR to a customer.</EmptyState>
        ) : rows.length === 0 ? (
          // The shop has rows, just none that this chip keeps.
          <EmptyState title={`${FILTERS[filter].empty} your last ${data.rows.length} rows.`} />
        ) : (
          <Panel>
            <ul>
              {rows.map((row) => (
                <ActivityRow key={row.txn_id} row={row} href={`/txn/${row.txn_id}`} />
              ))}
            </ul>
          </Panel>
        ))}

      {more && (
        <Button variant="quiet" className="mt-4" pending={loading} onClick={() => setLimit((l) => Math.min(l + STEP, MAX))}>
          Show more
        </Button>
      )}
    </div>
  );
}
