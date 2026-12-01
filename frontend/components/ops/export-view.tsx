"use client";

// Export: the one CSV for the whole site and its data dictionary (/export/…), served by the backend
// to the signed-in ops desk. Every download is saved under a dated name with its extension.
// The Excel workbook is built in the browser from the same two CSVs (no extra backend route):
// sheet "Transactions" + sheet "Data dictionary", header row frozen, filters on, numbers as numbers.

import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { asFailure, type ApiFailure } from "@/frontend/lib/api";
import { fetchText, saveBlob, todayStamp } from "@/frontend/lib/download";
import { workbookFromCsv } from "@/frontend/lib/xlsx";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";

type Kind = "xlsx" | "transactions.csv" | "data_dictionary.csv" | "data_dictionary.md";

const FILES: { kind: Exclude<Kind, "xlsx">; title: string; text: string; type: string }[] = [
  { kind: "transactions.csv", title: "Transactions (CSV)", text: "Every transaction on the site, one row each. Each group filters by product_line: wallet, merchant, shop, market.", type: "text/csv" },
  { kind: "data_dictionary.csv", title: "Data dictionary (CSV)", text: "Every column of the export: its meaning, type and allowed values.", type: "text/csv" },
  { kind: "data_dictionary.md", title: "Data dictionary (Markdown)", text: "The same dictionary, readable, for the project PDF.", type: "text/markdown" },
];

/** hatbazar-transactions-2026-12-01.csv */
function dated(kind: string): string {
  const dot = kind.lastIndexOf(".");
  return `hatbazar-${kind.slice(0, dot).replace(/_/g, "-")}-${todayStamp()}${kind.slice(dot)}`;
}

export function ExportView() {
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function run(kind: Kind) {
    setBusy(kind);
    setError(null);
    setSaved(null);
    try {
      if (kind === "xlsx") {
        const [transactions, dictionary] = await Promise.all([fetchText("/export/transactions.csv"), fetchText("/export/data_dictionary.csv")]);
        const blob = await workbookFromCsv([
          { name: "Transactions", csv: transactions },
          { name: "Data dictionary", csv: dictionary },
        ]);
        const name = `hatbazar-export-${todayStamp()}.xlsx`;
        saveBlob(blob, name);
        setSaved(name);
      } else {
        const file = FILES.find((f) => f.kind === kind)!;
        // The BOM lets Excel open the CSV as UTF-8 (Bangla words stay readable).
        const text = await fetchText(`/export/${kind}`);
        const name = dated(kind);
        saveBlob(new Blob([kind.endsWith(".csv") ? "﻿" : "", text], { type: `${file.type};charset=utf-8` }), name);
        setSaved(name);
      }
    } catch (err) {
      setError(asFailure(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader kicker="Ops desk" title="Export" lead="Downloads straight from the database. Never a PIN, a one-time code or an NID: the export reads only the transactions table." />
      <ErrorNotice error={error} className="mb-4" />
      {saved && (
        <Notice tone="ok" className="mb-4">
          Saved {saved}.
        </Notice>
      )}

      <Panel className="mb-3 border-neel">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-md">
            <p className="flex items-center gap-2 font-semibold">
              <FileSpreadsheet aria-hidden size={18} strokeWidth={1.75} className="text-neel" />
              Excel workbook (.xlsx)
            </p>
            <p className="text-sm text-ink-2">Two sheets, Transactions and Data dictionary: header frozen, filters on, amounts as numbers, wallet ids kept as text.</p>
          </div>
          <Button size="sm" pending={busy === "xlsx"} disabled={busy !== null} onClick={() => void run("xlsx")} icon={<Download aria-hidden size={16} strokeWidth={1.75} />}>
            Download .xlsx
          </Button>
        </div>
      </Panel>

      <ul className="grid gap-3">
        {FILES.map((f) => (
          <li key={f.kind}>
            <Panel>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-md">
                  <p className="font-semibold">{f.title}</p>
                  <p className="text-sm text-ink-2">{f.text}</p>
                  <p className="stretch-semi mt-1 text-xs text-ink-3">Saved as {dated(f.kind)}</p>
                </div>
                <Button variant="quiet" size="sm" pending={busy === f.kind} disabled={busy !== null} onClick={() => void run(f.kind)} icon={<Download aria-hidden size={16} strokeWidth={1.75} />}>
                  Download
                </Button>
              </div>
            </Panel>
          </li>
        ))}
      </ul>
      <Notice tone="info" title="Google Sheets" className="mt-5">
        Sheets reads the CSV without a sign-in through the export key: <code className="stretch-semi">=IMPORTDATA(&quot;https://&lt;site&gt;/export/transactions.csv?key=&lt;EXPORT_KEY&gt;&quot;)</code>. The key lives in the server settings, never in this page.
      </Notice>
    </div>
  );
}
