// Group 2's seed scenarios: settlements. The shop payments themselves come from wallet.ts
// (customers paying shops by code); this adds what the shops do with their takings.
// Called by backend/scripts/seed/index.ts, which runs every event in time order through settle_merchant().
import type { SeedContext, SeedEvent } from "./index";

export function merchantEvents(ctx: SeedContext): SeedEvent[] {
  const { at, chance } = ctx;
  const ev: SeedEvent[] = [];
  const add = (when: Date, label: string, run: () => Promise<unknown>) => ev.push({ at: when, label, run });

  // Extra QR payments at the four shops through the day (Group 2's own volume), on top of the shop
  // payments in wallet.ts. Small amounts, like tea, fruit, medicine and books.
  const CUSTOMERS = Array.from({ length: 12 }, (_, i) => `017110000${String(i + 1).padStart(2, "0")}`);
  const SHOPS = ["01911000001", "01911000002", "01911000003", "01911000004"];
  for (let day = 0; day < ctx.days; day++) {
    const n = ctx.between(7, 10);
    for (let k = 0; k < n; k++) {
      const when = at(day, ctx.between(day === 0 ? 11 : 8, 20), ctx.between(0, 59));
      const c = ctx.pick(CUSTOMERS);
      const shop = ctx.pick(SHOPS);
      const amount = ctx.between(30, 600, 10);
      add(when, `qr ${c}`, () => ctx.pay("merchant_pay", c, shop, amount, when));
    }
  }

  // Most evenings at 21:30 the evening job settles every shop with takings (about 4 nights in 5;
  // on the other nights takings carry over to the next settlement).
  for (let day = 0; day < ctx.days; day++) {
    if (chance(0.8)) add(at(day, 21, 30), "evening settlement", () => ctx.settle(null, at(day, 21, 30)));
  }

  // Some shops press "Settle now" in the afternoon instead of waiting for the evening.
  add(at(5, 14), "settle now M1", () => ctx.settle("01911000001", at(5, 14)));
  add(at(12, 13), "settle now M3", () => ctx.settle("01911000003", at(12, 13)));
  add(at(16, 15, 30), "settle now M2", () => ctx.settle("01911000002", at(16, 15, 30)));

  // Nothing to settle: a shop presses Settle now just after the evening job ran (refused, audit only).
  add(at(20, 21, 45), "settle now M4 (nothing)", () => ctx.settle("01911000004", at(20, 21, 45)));

  return ev;
}
