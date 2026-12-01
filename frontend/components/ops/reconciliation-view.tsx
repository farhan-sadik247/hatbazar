"use client";

// Reconciliation (GET /api/v1/ops/reconciliation): ten checks, run by the database in one snapshot,
// that the ledger, transactions, orders and payments agree. Each shows what must hold, the expected
// and actual values, and up to 20 rows that disagree.

import { RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { dateTime, humanize } from "@/frontend/lib/format";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { Badge } from "@/frontend/components/ui/badge";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type Check = { check: string; ok: boolean; what: string; expected: unknown; actual: unknown; problems: unknown[] };
type Recon = { checked_at: string; all_ok: boolean; checks: Check[] };

/** Values come from the database as numbers or small objects; show them plainly. */
function show(v: unknown): string {
  if (v === null || v === undefined) return "–";
  if (typeof v === "number") return v.toLocaleString("en-IN");
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

export function ReconciliationView() {
  const { data, error, loading, reload } = useApi<Recon>("/api/v1/ops/reconciliation");

  return (
    <div className="max-w-4xl">
      <PageHeader
        kicker="Ops desk"
        title="Reconciliation"
        lead="Ten checks that the ledger, the transactions, the orders and the payments agree, run in one database snapshot."
        actions={
          <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
            Run again
          </Button>
        }
      />
      <ErrorNotice error={error} className="mb-4" />
      {loading && !data ? (
        <Loading label="Running the checks" />
      ) : data ? (
        <div className="grid gap-4">
          <Notice tone={data.all_ok ? "ok" : "error"} title={data.all_ok ? "Everything agrees" : "Some checks disagree"}>
            {data.checks.filter((c) => c.ok).length} of {data.checks.length} checks pass · checked {dateTime(data.checked_at)}
          </Notice>
          <ul className="grid gap-3">
            {data.checks.map((c) => (
              <li key={c.check}>
                <Panel>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{humanize(c.check)}</p>
                      <p className="text-sm text-ink-2">{c.what}</p>
                    </div>
                    <Badge tone={c.ok ? "ok" : "no"}>{c.ok ? "Agrees" : "Disagrees"}</Badge>
                  </div>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 text-[13px]">
                    <dt className="text-ink-3">Expected</dt>
                    <dd className="stretch-semi break-all">{show(c.expected)}</dd>
                    <dt className="text-ink-3">Actual</dt>
                    <dd className="stretch-semi break-all">{show(c.actual)}</dd>
                  </dl>
                  {c.problems.length > 0 && (
                    <details className="mt-2 text-[13px]">
                      <summary className="cursor-pointer font-medium text-chili">{c.problems.length} row{c.problems.length === 1 ? "" : "s"} disagree</summary>
                      <ul className="mt-1 grid gap-1">
                        {c.problems.map((p, i) => (
                          <li key={i} className="break-all rounded bg-chili-wash px-2 py-1 font-mono text-xs">
                            {show(p)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </Panel>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
