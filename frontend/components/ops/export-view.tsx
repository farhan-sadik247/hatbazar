// Export: the one CSV for the whole site and its data dictionary (/export/…), served by the
// backend to the signed-in ops desk. Groups filter the CSV by product_line for their own sheet.

import { Download } from "lucide-react";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { buttonClass } from "@/frontend/components/ui/button";
import { Notice } from "@/frontend/components/ui/notice";

const FILES = [
  { file: "transactions.csv", title: "Transactions", text: "Every transaction on the site, one row each. Each group filters by product_line: wallet, merchant, shop, market." },
  { file: "data_dictionary.csv", title: "Data dictionary (CSV)", text: "Every column of the export: its meaning, type and allowed values." },
  { file: "data_dictionary.md", title: "Data dictionary (Markdown)", text: "The same dictionary, readable, for the project PDF." },
];

export function ExportView() {
  return (
    <div className="max-w-3xl">
      <PageHeader kicker="Ops desk" title="Export" lead="Downloads straight from the database. Never a PIN, a one-time code or an NID: the export reads only the transactions table." />
      <ul className="grid gap-3">
        {FILES.map((f) => (
          <li key={f.file}>
            <Panel>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-md">
                  <p className="font-semibold">{f.title}</p>
                  <p className="text-sm text-ink-2">{f.text}</p>
                  <p className="stretch-semi mt-1 text-xs text-ink-3">/export/{f.file}</p>
                </div>
                {/* A plain link: the browser downloads the file with the ops desk's session cookie. */}
                <a href={`/export/${f.file}`} download={f.file} className={buttonClass("quiet", "sm")}>
                  <Download aria-hidden size={16} strokeWidth={1.75} />
                  Download
                </a>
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
