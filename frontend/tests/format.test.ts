import { describe, expect, it } from "vitest";
import { dateTime, feeText, humanize, initials, orderStatus, signedTk, tk, txnType, walletId } from "@/frontend/lib/format";
import { withQuery } from "@/frontend/lib/api";

describe("screen formatting", () => {
  it("writes taka in the Bangladeshi grouping", () => {
    expect(tk(0)).toBe("Tk 0");
    expect(tk(505)).toBe("Tk 505");
    expect(tk(1350)).toBe("Tk 1,350");
    expect(tk(125000)).toBe("Tk 1,25,000");
    expect(tk(1000000)).toBe("Tk 10,00,000");
    expect(tk(-505)).toBe("−Tk 505");
    expect(tk(null)).toBe("Tk –");
  });

  it("signs amounts for activity rows and shows a zero fee as Free", () => {
    expect(signedTk(2000)).toBe("+Tk 2,000");
    expect(signedTk(-505)).toBe("−Tk 505");
    expect(signedTk(0)).toBe("Tk 0");
    expect(feeText(0)).toBe("Free");
    expect(feeText(5)).toBe("Tk 5");
  });

  it("shows times in Bangladesh time", () => {
    // 04:02 UTC is 10:02 in Dhaka (UTC+6).
    expect(dateTime("2026-11-29T04:02:00Z")).toBe("29 Nov, 10:02");
  });

  it("names types and statuses in words", () => {
    expect(txnType("merchant_pay")).toBe("Pay a shop");
    expect(txnType("something_new")).toBe("Something new");
    expect(orderStatus("out_for_delivery")).toBe("Out for delivery");
    expect(humanize("cod_fee")).toBe("COD fee");
    expect(humanize("mfs_clearing")).toBe("MFS clearing");
    expect(humanize("kyc_viewed")).toBe("KYC viewed");
  });

  it("formats ids and initials", () => {
    expect(walletId("01711000001")).toBe("017 1100 0001");
    expect(walletId("M-01911000001")).toBe("M-01911000001");
    expect(initials("Farzana Akter")).toBe("FA");
    expect(initials("Ops")).toBe("O");
  });

  it("builds query strings without empty values", () => {
    expect(withQuery("/api/v1/history", { limit: 10, q: "", x: undefined })).toBe("/api/v1/history?limit=10");
    expect(withQuery("/api/v1/bag?store=shop", { a: 1 })).toBe("/api/v1/bag?store=shop&a=1");
    expect(withQuery("/api/v1/me")).toBe("/api/v1/me");
  });
});
