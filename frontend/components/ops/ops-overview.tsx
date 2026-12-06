"use client";

// Ops overview: is the server up and does the ledger balance (GET /api/v1/health), and the trial
// balance (GET /api/v1/ops/trial-balance): each account's balance in the debit or credit column,
// totals that must match, and the same by account kind.

import { useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { humanize, tk } from "@/frontend/lib/format";
import { PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { Badge } from "@/frontend/components/ui/badge";
import { Chip } from "@/frontend/components/ui/layout";
import { DataTable, Td, Th } from "@/frontend/components/ui/table";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading, Skeleton } from "@/frontend/components/ui/loading";

type Health = { status: string; time: string; database: { status: string; latency_ms: number }; ledger: { total_debit: number; total_credit: number; balanced: boolean; lines: number; accounts: number } };
type Trial = {
  balanced: boolean;
  totals: { debit: number; credit: number };
  ledger: { total_debit: number; total_credit: number; lines: number };
  by_kind: { kind: string; accounts: number; debit: number; credit: number }[];
  accounts: { code: string; name: string; kind: string; debit: number; credit: number }[];
};

export function OpsOverview() {
  const [all, setAll] = useState(false);
  const health = useApi<Health>("/api/v1/health");
  const trial = useApi<Trial>("/api/v1/ops/trial-balance", { all: all ? 1 : null });
  const holds = useApi<{ count: number }>("/api/v1/ops/holds");
  const h = health.data;
  const t = trial.data;

  return (
    <div className="grid gap-6">
      <PageHeader
        kicker="Ops desk"
        title="Overview"
        lead="Every number here is read from the ledger just now."
        actions={
          <Button variant="quiet" size="sm" onClick={() => { health.reload(); trial.reload(); holds.reload(); }} pending={health.loading || trial.loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
            Refresh
          </Button>
        }
      />
      <ErrorNotice error={health.error ?? trial.error} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          dark
          label="Ledger"
          value={t ? (t.balanced ? "Balanced" : "Not balanced") : <Skeleton className="h-9 w-32 bg-white/15" />}
          note={t ? `Debits ${tk(t.ledger.total_debit)} = credits ${tk(t.ledger.total_credit)}` : " "}
        />
        <StatCard label="Database" value={h ? (h.database.status === "up" ? "Up" : "Down") : "–"} note={h ? `${h.database.latency_ms} ms · ${h.ledger.lines.toLocaleString("en-IN")} ledger lines` : " "} />
        <StatCard label="Accounts" value={h ? h.ledger.accounts : "–"} note="Ledger accounts in use" />
        <Link href="/ops/holds" className="text-ink no-underline">
          <StatCard label="Held payments" value={holds.data ? holds.data.count : "–"} note="Waiting for a decision on the holds desk" />
        </Link>
      </div>

      <Panel title="By account kind" flush>
        {t ? (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <Th>Kind</Th>
                <Th num>Accounts</Th>
                <Th num>Debit</Th>
                <Th num>Credit</Th>
              </tr>
            </thead>
            <tbody>
              {t.by_kind.map((k) => (
                <tr key={k.kind}>
                  <Td>{humanize(k.kind)}</Td>
                  <Td num>{k.accounts}</Td>
                  <Td num>{k.debit ? tk(k.debit) : ""}</Td>
                  <Td num>{k.credit ? tk(k.credit) : ""}</Td>
                </tr>
              ))}
              <tr className="font-bold">
                <Td>Total</Td>
                <Td />
                <Td num>{tk(t.totals.debit)}</Td>
                <Td num>{tk(t.totals.credit)}</Td>
              </tr>
            </tbody>
          </table>
        ) : (
          <Loading label="Reading the trial balance" />
        )}
      </Panel>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[19px] font-semibold">
            Trial balance {t && <Badge tone={t.balanced ? "ok" : "no"}>{t.balanced ? "Balanced" : "Not balanced"}</Badge>}
          </h2>
          <Chip on={all} onClick={() => setAll((v) => !v)}>
            Show zero accounts
          </Chip>
        </div>
        {t && (
          <DataTable>
            <thead>
              <tr>
                <Th>Account</Th>
                <Th>Kind</Th>
                <Th num>Debit</Th>
                <Th num>Credit</Th>
              </tr>
            </thead>
            <tbody>
              {t.accounts.map((a) => (
                <tr key={a.code}>
                  <Td>
                    {a.name}
                    <span className="stretch-semi block text-xs text-ink-3">{a.code}</span>
                  </Td>
                  <Td>{humanize(a.kind)}</Td>
                  <Td num>{a.debit ? tk(a.debit) : ""}</Td>
                  <Td num>{a.credit ? tk(a.credit) : ""}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </section>
    </div>
  );
}
