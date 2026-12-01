// The export's shape: Bangladesh timestamps, CSV quoting, no personal data, dictionary in step.
import { describe, expect, it } from "vitest";
import { DICTIONARY, EXPORT_COLUMNS, dhakaIso, dictionaryCsv, dictionaryMarkdown, toCsv, type ExportRow } from "@/backend/lib/core/export";

const row = (over: Partial<ExportRow> = {}): ExportRow => ({
  txn_id: "ABCD2345", occurred_at: "2026-11-29T18:04:00+06:00", product_line: "wallet", city: "Dhaka",
  channel: "app", method: "mfs", txn_type: "send", amount_tk: 500, fee_tk: 5, delivery_tk: 0,
  status: "success", rule_name: "", merchant_code: "", order_id: "", order_status: "", ...over,
});

describe("export", () => {
  it("writes times in Bangladesh time", () => {
    expect(dhakaIso("2026-11-29T12:04:00Z")).toBe("2026-11-29T18:04:00+06:00");
    expect(dhakaIso("2026-11-29T20:30:00.123Z")).toBe("2026-11-30T02:30:00+06:00"); // next day in Dhaka
  });

  it("has exactly the agreed columns and none with personal data", () => {
    expect(EXPORT_COLUMNS).toEqual([
      "txn_id", "occurred_at", "product_line", "city", "channel", "method", "txn_type", "amount_tk",
      "fee_tk", "delivery_tk", "status", "rule_name", "merchant_code", "order_id", "order_status",
    ]);
    // rule_name is the fraud rule's name (e.g. "velocity"), not a person's
    for (const c of EXPORT_COLUMNS.filter((x) => x !== "rule_name")) {
      expect(c).not.toMatch(/name|phone|wallet|device|pin|otp|nid|card|user/);
    }
  });

  it("quotes cells with commas, quotes or new lines", () => {
    const csv = toCsv([row({ city: 'Dhaka, "North"' }), row({ rule_name: "a\nb" })]);
    const lines = csv.split("\n");
    expect(lines[0]).toBe(EXPORT_COLUMNS.join(","));
    expect(lines[1]).toContain('"Dhaka, ""North"""');
    expect(csv).toContain('"a\nb"');
    expect(csv.endsWith("\n")).toBe(true);
  });

  it("documents every column, in order", () => {
    expect(DICTIONARY.map((d) => d[0])).toEqual([...EXPORT_COLUMNS]);
    expect(dictionaryCsv().split("\n")[0]).toBe("column,type,allowed,blank,used_for");
    expect(dictionaryMarkdown()).toContain("| txn_id |");
  });
});
