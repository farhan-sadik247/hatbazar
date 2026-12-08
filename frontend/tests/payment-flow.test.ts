import { describe, expect, it } from "vitest";
import { ApiFailure } from "@/frontend/lib/api";
import { actionLabel, cleanTo, clock, outcomeFor, PAYMENT_COPY, readQrLink } from "@/frontend/components/wallet/payment-helpers";

const fail = (status: number, code: string, body: unknown = null) => new ApiFailure(status, code, "msg", {}, body);

describe("payment flow helpers", () => {
  it("names the action with the server's total", () => {
    expect(actionLabel("send", 505)).toBe("Send Tk 505");
    expect(actionLabel("cash_out", 2020)).toBe("Cash out Tk 2,020");
    expect(actionLabel("merchant_pay", 120)).toBe("Pay Tk 120");
    expect(actionLabel("cash_in", 2000)).toBe("Cash in Tk 2,000");
  });

  it("says whose balance the fee screen shows", () => {
    expect(PAYMENT_COPY.cash_in.balanceLabel).toBe("Your float");
    expect(PAYMENT_COPY.send.lowBalance(100, 505)).toBe("Not enough balance. Your wallet has Tk 100 and this needs Tk 505.");
    expect(PAYMENT_COPY.cash_in.lowBalance(100, 2000)).toContain("Only the ops desk can add float");
  });

  it("tidies what was typed in the to box", () => {
    expect(cleanTo(" 017 1100 0002 ")).toBe("01711000002");
    expect(cleanTo("m-01911000001")).toBe("M-01911000001");
  });

  it("counts the quote down as m:ss", () => {
    expect(clock(300)).toBe("5:00");
    expect(clock(272.4)).toBe("4:32");
    expect(clock(-3)).toBe("0:00");
  });

  it("goes to the result page for a refused payment that was recorded", () => {
    const refused = fail(422, "daily_send_limit", { txn_id: "T-100042", status: "failed", rule: "daily_send_limit" });
    expect(outcomeFor(refused)).toEqual({ kind: "result", txnId: "T-100042" });
  });

  it("does not treat a plain validation error as a result", () => {
    expect(outcomeFor(fail(422, "validation", { error: {} })).kind).toBe("error");
  });

  it("stays on the PIN screen for a wrong PIN", () => {
    expect(outcomeFor(fail(401, "wrong_pin")).kind).toBe("wrong_pin");
    expect(outcomeFor(fail(401, "unauthenticated")).kind).toBe("error");
  });

  it("starts again when the quote cannot be used, and warns when it may have been paid", () => {
    expect(outcomeFor(fail(409, "quote_used"))).toEqual({ kind: "start_again", used: true });
    expect(outcomeFor(fail(409, "quote_cancelled"))).toEqual({ kind: "start_again", used: false });
    expect(outcomeFor(fail(410, "quote_expired"))).toEqual({ kind: "start_again", used: false });
    expect(outcomeFor(fail(404, "quote_not_found"))).toEqual({ kind: "start_again", used: false });
  });

  it("tells the person to wait after too many tries", () => {
    expect(outcomeFor(fail(429, "too_many_attempts")).kind).toBe("too_many");
  });

  it("prefills only safe values from a shop's QR link", () => {
    expect(readQrLink("m-01911000001", "120")).toEqual({ to: "M-01911000001", amount: "120" });
    expect(readQrLink("M-01911000001", null)).toEqual({ to: "M-01911000001", amount: "" });
    expect(readQrLink("<script>", "12.5")).toEqual({ to: "", amount: "" });
    expect(readQrLink(null, "-5")).toEqual({ to: "", amount: "" });
  });
});
