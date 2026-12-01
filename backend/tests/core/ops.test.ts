// Ops desk filters (query strings) and the small helpers behind them.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { dhakaDayStart, dhakaNextDayStart, likeEscape } = await import("@/backend/lib/core/ops");
const { opsAuditQuery, opsKycQuery, opsTransactionsQuery, opsTrialBalanceQuery } = await import("@/backend/lib/core/schemas");

const fieldsOf = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; code: string; keys?: string[] }[] } }) =>
  [...new Set((r.error?.issues ?? []).map((i) => (i.code === "unrecognized_keys" ? i.keys![0] : String(i.path[0]))))];

describe("ops filters", () => {
  it("defaults to 50 rows from the start", () => {
    expect(opsTransactionsQuery.parse({})).toEqual({ limit: 50, offset: 0 });
  });

  it("reads numbers from the query string and caps the page at 200", () => {
    expect(opsTransactionsQuery.parse({ limit: "10", offset: "20" })).toMatchObject({ limit: 10, offset: 20 });
    expect(fieldsOf(opsTransactionsQuery.safeParse({ limit: "500" }))).toEqual(["limit"]);
    expect(fieldsOf(opsTransactionsQuery.safeParse({ limit: "abc" }))).toEqual(["limit"]);
  });

  it("accepts the real values and refuses others", () => {
    expect(opsTransactionsQuery.parse({ status: "held", city: "Sylhet", channel: "qr", rule: "velocity", wallet: "01711000001" }))
      .toMatchObject({ status: "held", city: "Sylhet", channel: "qr", rule: "velocity", wallet: "01711000001" });
    expect(fieldsOf(opsTransactionsQuery.safeParse({ status: "pending" }))).toEqual(["status"]);
    expect(fieldsOf(opsTransactionsQuery.safeParse({ city: "Gotham" }))).toEqual(["city"]);
    expect(fieldsOf(opsTransactionsQuery.safeParse({ wallet: "12345" }))).toEqual(["wallet"]);
    expect(fieldsOf(opsTransactionsQuery.safeParse({ rule: "Velocity'; drop" }))).toEqual(["rule"]);
  });

  it("refuses unknown filters so a typo is not silently ignored", () => {
    expect(fieldsOf(opsTransactionsQuery.safeParse({ stauts: "held" }))).toEqual(["stauts"]);
    expect(fieldsOf(opsTrialBalanceQuery.safeParse({ everything: "1" }))).toEqual(["everything"]);
  });

  it("checks dates", () => {
    expect(opsTransactionsQuery.parse({ from: "2026-11-09", to: "2026-11-29" })).toMatchObject({ from: "2026-11-09", to: "2026-11-29" });
    expect(fieldsOf(opsTransactionsQuery.safeParse({ from: "29/11/2026" }))).toEqual(["from"]);
    expect(fieldsOf(opsTransactionsQuery.safeParse({ from: "2026-02-30" }))).toEqual(["from"]);
    expect(fieldsOf(opsTransactionsQuery.safeParse({ from: "2026-11-29", to: "2026-11-01" }))).toEqual(["to"]);
  });

  it("audit: upper-cases a transaction id and checks its alphabet", () => {
    expect(opsAuditQuery.parse({ txn_id: "9kx2a7qp" }).txn_id).toBe("9KX2A7QP");
    expect(fieldsOf(opsAuditQuery.safeParse({ txn_id: "OOOOOOOO" }))).toEqual(["txn_id"]); // no O in the alphabet
    expect(fieldsOf(opsAuditQuery.safeParse({ q: "x".repeat(61) }))).toEqual(["q"]);
    expect(opsAuditQuery.parse({ actor: "seed" }).actor).toBe("seed");
  });

  it("kyc: match includes 'missing' for users without a vault record", () => {
    expect(opsKycQuery.parse({ match: "missing" })).toEqual({ match: "missing" });
    expect(fieldsOf(opsKycQuery.safeParse({ nid: "1990" }))).toEqual(["nid"]);
  });
});

describe("ops helpers", () => {
  it("turns a Bangladesh day into UTC bounds (inclusive 'to')", () => {
    expect(dhakaDayStart("2026-11-29")).toBe("2026-11-28T18:00:00.000Z");
    expect(dhakaNextDayStart("2026-11-29")).toBe("2026-11-29T18:00:00.000Z");
    expect(dhakaNextDayStart("2026-12-31")).toBe("2026-12-31T18:00:00.000Z");
  });

  it("escapes LIKE wildcards in the audit search box", () => {
    expect(likeEscape("100%")).toBe("100\\%");
    expect(likeEscape("cash_in")).toBe("cash\\_in");
    expect(likeEscape("a\\b")).toBe("a\\\\b");
  });
});
