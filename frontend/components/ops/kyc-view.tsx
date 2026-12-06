"use client";

// The KYC vault view (GET /api/v1/ops/kyc): each person's mock e-KYC result. Never the NID or its
// fingerprint, only the masked id. Opening this list writes a kyc_viewed audit line (who, how many
// rows, which filters), because it is the one screen that reads the vault.

import { useState } from "react";
import { useApi } from "@/frontend/lib/hooks";
import { date, humanize, walletId } from "@/frontend/lib/format";
import { PageHeader, StatCard } from "@/frontend/components/ui/layout";
import { Badge } from "@/frontend/components/ui/badge";
import { DataTable, Td, Th } from "@/frontend/components/ui/table";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { activeFilters, FilterForm, type FilterDef, type Filters } from "./filter-form";

type Row = { wallet_id: string; name: string; role: string; city: string; tier: string; masked_id: string | null; opened_at: string; match_result: string | null; sanction_clear: boolean | null; checked_at: string | null };
type Kyc = { count: number; summary: { match: number; partial: number; missing: number }; rows: Row[] };

const DEFS: FilterDef[] = [
  { key: "match", label: "e-KYC result", kind: "select", options: [{ value: "match", label: "Match" }, { value: "partial", label: "Partial" }, { value: "missing", label: "No vault record" }] },
  { key: "role", label: "Role", kind: "select", options: ["customer", "agent", "merchant", "seller", "admin"].map((r) => ({ value: r, label: humanize(r) })) },
  { key: "tier", label: "Tier", kind: "select", options: [{ value: "full", label: "Full" }, { value: "basic", label: "Basic" }] },
  { key: "wallet", label: "Wallet id", kind: "text", placeholder: "01711000004" },
];

export function KycView() {
  const [draft, setDraft] = useState<Filters>({});
  const [applied, setApplied] = useState<Filters>({});
  const { data, error, loading } = useApi<Kyc>("/api/v1/ops/kyc", activeFilters(applied));

  return (
    <div>
      <PageHeader kicker="Ops desk" title="KYC" lead="Mock e-KYC results from the vault. Only the masked id is ever shown." />
      <Notice tone="info" className="mb-5 max-w-3xl">
        Opening this list is recorded in the audit log (kyc_viewed), with how many rows and which filters.
      </Notice>
      <FilterForm defs={DEFS} draft={draft} onDraft={setDraft} onApply={() => setApplied(draft)} onClear={() => { setDraft({}); setApplied({}); }} error={error?.status === 422 ? error : null} />
      <ErrorNotice error={error} className="mb-4" />
      {data && (
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          <StatCard label="Match" value={data.summary.match} note="Full tier" />
          <StatCard label="Partial" value={data.summary.partial} note="Basic tier, lower limits" />
          <StatCard label="No vault record" value={data.summary.missing} note="Seeded staff accounts" />
        </div>
      )}
      {loading && !data ? (
        <Loading label="Reading the vault" />
      ) : data ? (
        <DataTable className={loading ? "opacity-60" : undefined}>
          <thead>
            <tr>
              <Th>Person</Th>
              <Th>Role</Th>
              <Th>Tier</Th>
              <Th>Masked id</Th>
              <Th>e-KYC</Th>
              <Th>Opened</Th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.wallet_id}>
                <Td>
                  {r.name}
                  <span className="stretch-semi block text-xs text-ink-3">
                    {walletId(r.wallet_id)} · {r.city}
                  </span>
                </Td>
                <Td>{humanize(r.role)}</Td>
                <Td>{humanize(r.tier)}</Td>
                <Td className="stretch-semi tracking-[0.04em]">{r.masked_id ?? "–"}</Td>
                <Td>
                  {r.match_result ? <Badge tone={r.match_result === "match" ? "ok" : "hold"}>{humanize(r.match_result)}</Badge> : <Badge tone="plain">No record</Badge>}
                  {r.sanction_clear === true && <span className="block text-xs text-ink-3">Sanction check clear</span>}
                </Td>
                <Td className="whitespace-nowrap">{date(r.opened_at)}</Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : null}
    </div>
  );
}
