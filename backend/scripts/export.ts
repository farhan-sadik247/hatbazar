// npm run export
// Writes backend/exports/transactions.csv, backend/exports/data_dictionary.csv and backend/exports/data_dictionary.md
// from the database in .env.local (the files for the Discord submission). backend/exports/ is git-ignored.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { dictionaryCsv, dictionaryMarkdown, fetchExportRows, toCsv } from "../lib/core/export";
import { writeAudit } from "../lib/core/record";

process.loadEnvFile(".env.local");
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function main() {
  const rows = await fetchExportRows(client);
  const dir = join(process.cwd(), "backend", "exports");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "transactions.csv"), toCsv(rows));
  writeFileSync(join(dir, "data_dictionary.csv"), dictionaryCsv());
  writeFileSync(join(dir, "data_dictionary.md"), dictionaryMarkdown());
  await writeAudit(client, "export-script", "export_written", { detail: `${rows.length} rows to transactions.csv` });

  const count = (k: keyof (typeof rows)[number]) =>
    Object.entries(rows.reduce<Record<string, number>>((m, r) => ((m[String(r[k])] = (m[String(r[k])] ?? 0) + 1), m), {}))
      .map(([v, n]) => `${v} ${n}`)
      .join(", ");
  const dates = new Set(rows.map((r) => String(r.occurred_at).slice(0, 10))).size;
  console.log(`Wrote ${rows.length} rows to backend/exports/transactions.csv (+ data_dictionary.csv, data_dictionary.md)`);
  console.log(`  dates: ${dates} · cities: ${count("city")}`);
  console.log(`  status: ${count("status")} · channel: ${count("channel")}`);
  console.log(`  type: ${count("txn_type")}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
