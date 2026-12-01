// Group 1's seed scenarios: 21 days of wallet activity, plus planted cases so every rule fires.
// Called by backend/scripts/seed/index.ts, which runs all events in time order through wallet_payment()
// (the same database function the API uses), so the fraud rules decide every outcome.
import type { SeedContext, SeedEvent } from "./index";

const CUSTOMERS = Array.from({ length: 12 }, (_, i) => `017110000${String(i + 1).padStart(2, "0")}`);
const AGENT_BY_CITY: Record<string, string> = {
  Dhaka: "01811000001",
  Chattogram: "01811000002",
  Sylhet: "01811000003",
  Khulna: "01811000004",
  Rajshahi: "01811000005",
};
const MERCHANT_BY_CITY: Record<string, string> = {
  Dhaka: "01911000001",
  Chattogram: "01911000002",
  Sylhet: "01911000003",
  Khulna: "01911000004",
};
const MERCHANTS = Object.values(MERCHANT_BY_CITY);

export function walletEvents(ctx: SeedContext): SeedEvent[] {
  const { rnd, pick, between, chance, at, city } = ctx;
  const ev: SeedEvent[] = [];
  const agentFor = (c: string) => AGENT_BY_CITY[city(c)] ?? AGENT_BY_CITY.Dhaka; // Rangpur uses the Dhaka agent
  const merchantFor = (c: string) => (chance(0.7) && MERCHANT_BY_CITY[city(c)]) || pick(MERCHANTS);
  const add = (when: Date, label: string, run: () => Promise<unknown>) => ev.push({ at: when, label, run });

  // Day 0: every customer cashes in at an agent (Farzana a larger amount for the limit scenarios).
  CUSTOMERS.forEach((c, i) => {
    const amount = c === "01711000001" ? 40_000 : between(4_000, 20_000, 500);
    add(at(0, 9, 10 + i * 4), `cash-in ${c}`, () => ctx.pay("cash_in", agentFor(c), c, amount, at(0, 9, 10 + i * 4)));
  });

  // Ordinary days: 17-24 payments each, at random times between 08:00 and 21:59.
  for (let day = 0; day < ctx.days; day++) {
    const n = between(17, 24);
    for (let k = 0; k < n; k++) {
      const when = at(day, between(day === 0 ? 11 : 8, 21), between(0, 59));
      const c = pick(CUSTOMERS);
      const r = rnd();
      if (r < 0.4) {
        let to = pick(CUSTOMERS);
        while (to === c) to = pick(CUSTOMERS);
        const amount = pick([100, 200, 300, 500, 500, 700, 1_000, 1_000, 1_500, 2_000, 2_500, 3_000]);
        add(when, `send ${c}`, () => ctx.pay("send", c, to, amount, when));
      } else if (r < 0.68) {
        const amount = between(40, 1_200, 10);
        add(when, `shop ${c}`, () => ctx.pay("merchant_pay", c, merchantFor(c), amount, when));
      } else if (r < 0.82) {
        const amount = between(500, 4_500, 100);
        add(when, `cash-out ${c}`, () => ctx.pay("cash_out", c, agentFor(c), amount, when));
      } else {
        const amount = between(1_000, 9_000, 500);
        add(when, `cash-in ${c}`, () => ctx.pay("cash_in", agentFor(c), c, amount, when));
      }
    }
  }

  // ---- Planted scenarios: each rule fires on purpose ----

  // velocity: three bursts of quick shop payments (the 6th and later attempts are held)
  const burst = (day: number, h: number, c: string, m: string, count: number) => {
    for (let k = 0; k < count; k++) {
      const when = at(day, h, k * 1);
      add(when, `velocity burst ${c}`, () => ctx.pay("merchant_pay", c, m, pick([30, 40, 50, 60]), when));
    }
  };
  burst(3, 13, "01711000007", "01911000001", 7);
  burst(9, 18, "01711000002", "01911000002", 6);
  burst(15, 17, "01711000012", "01911000001", 6);

  // daily_send_limit: Tk 15,000 then Tk 12,000 on the same day; a basic-tier wallet over Tk 5,000
  add(at(6, 10), "limit 1", () => ctx.pay("send", "01711000001", "01711000005", 15_000, at(6, 10)));
  add(at(6, 15), "limit 2 (refused)", () => ctx.pay("send", "01711000001", "01711000011", 12_000, at(6, 15)));
  add(at(17, 11), "basic 1", () => ctx.pay("send", "01711000004", "01711000008", 3_000, at(17, 11)));
  add(at(17, 16), "basic 2 (refused)", () => ctx.pay("send", "01711000004", "01711000008", 2_500, at(17, 16)));
  add(at(13, 12), "limit 3 (refused)", () => ctx.pay("send", "01711000010", "01711000008", 30_000, at(13, 12)));

  // not enough balance (refused, no rule). On day 0 just after the cash-in, before the wallet has made
  // any payment, so amount_spike (which needs 3 earlier payments) cannot hold it first.
  add(at(0, 10, 30), "too much", () => ctx.pay("cash_out", "01711000009", agentFor("01711000009"), 40_000, at(0, 10, 30)));

  // cashout_after_cashin: big cash-in, then a big cash-out the same day from a phone first seen that day
  const newDeviceCashout = (day: number, c: string, cashin: number, cashout: number) => {
    const phone = `newphone-${day}-${c}`;
    add(at(day, 10), `big cash-in ${c}`, () => ctx.pay("cash_in", agentFor(c), c, cashin, at(day, 10)));
    add(at(day, 13, 50), `new device ${c}`, () => ctx.device(c, phone, at(day, 13, 50)));
    add(at(day, 14), `cash-out after cash-in ${c}`, () => ctx.pay("cash_out", c, agentFor(c), cashout, at(day, 14), phone));
  };
  newDeviceCashout(12, "01711000004", 15_000, 9_000);
  newDeviceCashout(18, "01711000011", 12_000, 6_000);

  // amount_spike: a payment far above the wallet's usual size (its 7-day average), on a known phone.
  // A morning cash-in pays for it, so it is held by the rule rather than refused for balance.
  const spike = (day: number, c: string, type: "send" | "merchant_pay", to: string, cashin: number, amount: number) => {
    add(at(day, 9, 30), `spike cash-in ${c}`, () => ctx.pay("cash_in", agentFor(c), c, cashin, at(day, 9, 30)));
    add(at(day, 19), `amount spike ${c}`, () => ctx.pay(type, c, to, amount, at(day, 19)));
  };
  spike(10, "01711000006", "merchant_pay", "01911000003", 10_000, 7_500);
  spike(19, "01711000005", "send", "01711000001", 15_000, 12_000);

  return ev;
}
