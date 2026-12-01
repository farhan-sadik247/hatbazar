"use client";

// W8: history. GET /api/v1/history returns rows with their status and effect;
// the chips only choose which of those rows to show.

import { useState, type ReactNode } from "react";
import { useApi } from "@/frontend/lib/hooks";
import { ActivityRow } from "@/frontend/components/ui/activity-row";
import { Chip, EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import type { History } from "./wallet-home";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "in", label: "Money in" },
  { key: "out", label: "Money out" },
  { key: "held", label: "Held" },
  { key: "failed", label: "Refused" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

export function HistoryList({ back, kicker = "HatPay", emptyAction }: { back: { href: string; label: string }; kicker?: string; emptyAction?: ReactNode }) {
  const [limit, setLimit] = useState(50);
  const [filter, setFilter] = useState<FilterKey>("all");
  const { data, error, loading } = useApi<History>("/api/v1/history", { limit });

  const rows = (data?.rows ?? []).filter((r) => {
    if (filter === "all") return true;
    if (filter === "held" || filter === "failed") return r.status === filter;
    return r.direction === filter && r.status === "success";
  });

  return (
    <div className="max-w-3xl">
      <PageHeader back={back} kicker={kicker} title="History" lead="Every payment, including held and refused ones. Open one to see its ledger slip." />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <Chip key={f.key} on={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label}
          </Chip>
        ))}
      </div>
      <ErrorNotice error={error} className="mb-4" />
      <Panel>
        {loading && !data ? (
          <Loading label="Reading your history" />
        ) : rows.length > 0 ? (
          <ul>
            {rows.map((r) => (
              <ActivityRow key={r.txn_id} row={r} />
            ))}
          </ul>
        ) : (
          <EmptyState title={filter === "all" ? "No payments yet" : "Nothing here"} action={filter === "all" ? emptyAction : undefined}>
            {filter === "all" ? "Your payments appear here as soon as they are made." : "No payments match this filter in the rows loaded."}
          </EmptyState>
        )}
      </Panel>
      {data && data.count >= limit && limit < 200 && (
        <div className="mt-4">
          <Button variant="quiet" onClick={() => setLimit(200)} pending={loading}>
            Show more (up to 200)
          </Button>
        </div>
      )}
    </div>
  );
}
