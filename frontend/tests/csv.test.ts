import { describe, expect, it } from "vitest";
import { cellValue, parseCsv } from "@/frontend/lib/csv";

describe("parseCsv (the export CSV, read in the browser)", () => {
  it("reads plain rows and ignores the trailing newline", () => {
    expect(parseCsv("a,b\n1,2\n")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("handles quotes, commas and line breaks inside quotes, CRLF and a BOM", () => {
    const csv = '﻿txn_id,reason\r\n9KX2A7QP,"Not enough balance, Tk 1,235"\r\nH8SPLGSK,"said ""ok""\nthen left"\r\n';
    expect(parseCsv(csv)).toEqual([
      ["txn_id", "reason"],
      ["9KX2A7QP", "Not enough balance, Tk 1,235"],
      ["H8SPLGSK", 'said "ok"\nthen left'],
    ]);
  });

  it("keeps empty fields", () => {
    expect(parseCsv("a,,c\n,,\n")).toEqual([["a", "", "c"], ["", "", ""]]);
  });
});

describe("cellValue (what Excel stores)", () => {
  it("turns whole numbers into numbers", () => {
    expect(cellValue("505")).toBe(505);
    expect(cellValue("-120")).toBe(-120);
    expect(cellValue("0")).toBe(0);
  });

  it("keeps wallet ids, dates and words as text", () => {
    expect(cellValue("01711000001")).toBe("01711000001");
    expect(cellValue("2026-11-29T04:02:00Z")).toBe("2026-11-29T04:02:00Z");
    expect(cellValue("velocity")).toBe("velocity");
    expect(cellValue("")).toBe("");
    expect(cellValue("12.5")).toBe("12.5");
  });
});
