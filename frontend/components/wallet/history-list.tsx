"use client";

// W8 History (customer) and the agent's history: GET /api/v1/history, newest first, with held and
// refused rows. The chips only filter rows already loaded; nothing is fetched or counted here.

import { useState } from "react";
import { useApi } from "@/frontend/lib/hooks";
import { ActivityRow, type HistoryRow } from "@/frontend/components/ui/activity-row";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { Chip, EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type History = { count: number; rows: HistoryRow[] };
type Filter = { label: string; keep: (r: HistoryRow) => boolean };

const STEP = 50;
const MAX = 200;

const held: Filter = { label: "Held", keep: (r) => r.status === "held" };
const refused: Filter = { label: "Refused", keep: (r) => r.status === "failed" };

const VARIANTS = {
  wallet: {
    kicker: "HatPay",
    lead: "Every payment, newest first, including held and refused ones. Open one to see its ledger slip.",
    filters: [
      { label: "All", keep: () => true },
      { label: "Sent", keep: (r) => r.direction === "out" && r.status === "success" },
      { label: "Received", keep: (r) => r.direction === "in" && r.status === "success" },
      held,
      refused,
    ] satisfies Filter[],
    empty: { title: "No payments yet.", hint: "Ask an agent to cash in, then send money.", action: { href: "/pay/send", label: "Send money" } },
  },
  agent: {
    kicker: "HatPay · agent desk",
    lead: "Your cash-ins and the cash-outs customers made at your desk. Open one to see its ledger slip.",
    filters: [
      { label: "All", keep: () => true },
      { label: "Cash-ins", keep: (r) => r.type === "cash_in" },
      { label: "Cash-outs", keep: (r) => r.type === "cash_out" },
      held,
      refused,
    ] satisfies Filter[],
    empty: { title: "No cash-ins yet.", hint: "Start with a customer's wallet number and an amount.", action: { href: "/agent/cash-in", label: "New cash-in" } },
  },
};

export function HistoryList({ variant }: { variant: keyof typeof VARIANTS }) {
  const v = VARIANTS[variant];
  const [limit, setLimit] = useState(STEP);
  const [filter, setFilter] = useState(0);
  const { data, error, loading } = useApi<History>("/api/v1/history", { limit });

  const rows = data?.rows.filter(v.filters[filter].keep) ?? [];
  const more = data !== null && data.rows.length >= limit && limit < MAX;

  return (
    <div className="max-w-3xl">
      <PageHeader kicker={v.kicker} title="History" lead={v.lead} />
      <ErrorNotice error={error} className="mb-4" />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Show">
        {v.filters.map((f, i) => (
          <Chip key={f.label} on={filter === i} onClick={() => setFilter(i)}>
            {f.label}
          </Chip>
        ))}
      </div>

      {!data && loading && <Loading label="Reading your history" />}
      {data &&
        (data.rows.length === 0 ? (
          <EmptyState title={v.empty.title} action={<LinkButton href={v.empty.action.href}>{v.empty.action.label}</LinkButton>}>
            {v.empty.hint}
          </EmptyState>
        ) : rows.length === 0 ? (
          // There are rows, just none that this chip keeps.
          <EmptyState title={`Nothing under ${v.filters[filter].label} in your last ${data.rows.length} rows.`}>Try All, or show more.</EmptyState>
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
