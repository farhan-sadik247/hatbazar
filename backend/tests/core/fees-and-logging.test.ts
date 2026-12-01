import { describe, expect, it } from "vitest";
import { safeError } from "@/backend/lib/core/log";
import { walletFeeSheet } from "@/backend/lib/wallet/fees";
import { WALLET_LIMITS, WALLET_RULES } from "@/backend/lib/wallet/rules";
import { GET } from "@/app/(backend)/api/v1/fees/route";

describe("safe error logging", () => {
  it("drops a Postgres error's details and hint (they can hold a row with the PIN hash)", () => {
    const pgError = {
      name: "PostgrestError",
      code: "23514",
      message: 'new row for relation "users" violates check constraint',
      details: "Failing row contains (…, 01711000001, Test, customer, Dhaka, full, null, t, salt123, hash456, …).",
      hint: null,
    };
    const safe = safeError(pgError);
    expect(safe).toEqual({ name: "PostgrestError", code: "23514", message: 'new row for relation "users" violates check constraint' });
    expect(JSON.stringify(safe)).not.toMatch(/salt123|hash456|Failing row/);
  });

  it("removes a failing row even if it ends up inside the message", () => {
    const safe = safeError(new Error("insert failed. Failing row contains (secret-hash)."));
    expect(safe.message).not.toContain("secret-hash");
  });

  it("handles non-error values", () => {
    expect(safeError("boom")).toEqual({ name: "Error", message: "boom" });
  });
});

describe("GET /api/v1/fees", () => {
  it("lists Group 1's fees exactly as the quote charges them", () => {
    const sheet = walletFeeSheet(WALLET_LIMITS, WALLET_RULES);
    const byType = Object.fromEntries(sheet.fees.map((f) => [f.type, f.fee]));
    expect(byType).toEqual({
      send: "Tk 5 flat",
      cash_out: "1% (minimum Tk 10)",
      merchant_pay: "Free",
      cash_in: "Free",
    });
  });

  it("includes the send limits and every wallet rule by name", async () => {
    const body = await GET().json();
    expect(body.test_money).toBe(true);
    expect(body.products.wallet.limits.daily_send.full).toBe(25_000);
    expect(body.products.wallet.limits.monthly_send.all).toBe(300_000);
    expect(body.products.wallet.rules.map((r: { name: string }) => r.name)).toEqual([
      "daily_send_limit",
      "monthly_send_limit",
      "velocity",
      "cashout_after_cashin",
      "amount_spike",
    ]);
  });
});
