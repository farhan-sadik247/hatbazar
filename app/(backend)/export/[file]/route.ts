import type { NextRequest } from "next/server";
import { db } from "@/backend/lib/core/db";
import { ApiError } from "@/backend/lib/core/errors";
import { dictionaryCsv, dictionaryMarkdown, fetchExportRows, toCsv } from "@/backend/lib/core/export";
import { requireExportAccess } from "@/backend/lib/core/export-access";
import { handle } from "@/backend/lib/core/http";

const FILES = {
  "transactions.csv": "text/csv; charset=utf-8",
  "data_dictionary.csv": "text/csv; charset=utf-8",
  "data_dictionary.md": "text/markdown; charset=utf-8",
} as const;

// GET /export/transactions.csv · /export/data_dictionary.csv · /export/data_dictionary.md
// Live: always the current data. Ops desk session, or ?key=<EXPORT_KEY> for Google Sheets:
//   =IMPORTDATA("https://<site>/export/transactions.csv?key=<EXPORT_KEY>")
export const GET = handle(async (req: NextRequest, ctx: RouteContext<"/export/[file]">) => {
  const file = (await ctx.params).file as keyof typeof FILES;
  if (!(file in FILES)) throw new ApiError(404, "not_found", "Files: transactions.csv, data_dictionary.csv, data_dictionary.md.");
  await requireExportAccess(req);
  const body =
    file === "transactions.csv" ? toCsv(await fetchExportRows(db())) : file === "data_dictionary.csv" ? dictionaryCsv() : dictionaryMarkdown();
  return new Response(body, {
    headers: {
      "Content-Type": FILES[file],
      // attachment, not inline: the browser downloads it under its real name, extension included
      // (inline made some browsers show the file and save it without ".csv"). IMPORTDATA ignores this.
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
});
