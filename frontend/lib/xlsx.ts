"use client";

// Builds a real .xlsx workbook in the browser from the export CSVs. exceljs is loaded only when
// someone asks for an Excel file, so it never weighs on the other pages.

import { cellValue, parseCsv } from "./csv";

export type SheetSpec = { name: string; csv: string };

export async function workbookFromCsv(sheets: SheetSpec[]): Promise<Blob> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Hatbazar (test money)";
  wb.created = new Date();

  for (const s of sheets) {
    const [header = [], ...rows] = parseCsv(s.csv);
    const ws = wb.addWorksheet(s.name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.addRow(header);
    for (const r of rows) ws.addRow(r.map(cellValue));

    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2B3BAA" } }; // neel
    if (header.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: header.length } };

    // Width from the longest value in each column (capped), so the sheet opens readable.
    header.forEach((h, i) => {
      let w = h.length;
      for (const r of rows) w = Math.max(w, (r[i] ?? "").length);
      ws.getColumn(i + 1).width = Math.min(Math.max(w + 2, 8), 60);
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
