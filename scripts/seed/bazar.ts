// Group 4's seed scenarios: Bazar orders over the 21 days (one seller per order), packed and sent
// by the seller, confirmed by the buyer, escrow released. Planted high_cod holds on the cane armchair.
import { orderEvents, type OrderPlan } from "./orders";
import type { SeedContext, SeedEvent } from "./index";

const CUSTOMERS = Array.from({ length: 12 }, (_, i) => `017110000${String(i + 1).padStart(2, "0")}`);

export function bazarEvents(ctx: SeedContext): SeedEvent[] {
  const { pick, between, chance, rnd } = ctx;
  const market = ctx.products.filter((p) => p.store === "market");
  const armchair = market.find((p) => p.name === "Cane armchair")!;
  const everyday = market.filter((p) => p.id !== armchair.id);
  const sellers = [...new Set(everyday.map((p) => p.seller))];
  const ev: SeedEvent[] = [];
  let n = 0;

  for (let day = 0; day < ctx.days; day++) {
    const orders = between(7, 10);
    for (let k = 0; k < orders; k++) {
      const seller = pick(sellers);
      const theirs = everyday.filter((p) => p.seller === seller);
      const lines = [...new Set(Array.from({ length: between(1, 2) }, () => pick(theirs).id))].map((product) => ({ product, qty: between(1, 2) }));
      const method = chance(0.75) ? "mfs" : "cod";
      const r = rnd();
      const plan: OrderPlan = {
        buyer: pick(CUSTOMERS),
        store: "market",
        lines,
        method,
        day,
        hour: between(9, 22),
        minute: between(0, 59),
        payments: method === "mfs" ? (r < 0.06 ? ["decline", "normal"] : r < 0.09 ? ["short", "normal"] : r < 0.11 ? "abandon" : ["normal"]) : undefined,
        confirmBy: chance(0.85) ? "buyer" : "ops",
        hold: chance(0.8) ? "release" : "reject", // a big COD order (high_cod) is reviewed by the ops desk
        ending: chance(0.06) ? "refund_after_delivery" : method === "mfs" && chance(0.03) ? "refund_before_delivery" : "delivered",
        label: `bazar#${++n}`,
      };
      ev.push(...orderEvents(ctx, plan));
    }
  }

  // ---- Planted: high_cod (a cash-on-delivery order above Tk 5,000 is held) ----
  ev.push(...orderEvents(ctx, { buyer: "01711000001", store: "market", lines: [{ product: armchair.id, qty: 1 }], method: "cod", day: 7, hour: 11, minute: 25, hold: "release", label: "bazar high_cod released" }));
  ev.push(...orderEvents(ctx, { buyer: "01711000009", store: "market", lines: [{ product: armchair.id, qty: 1 }], method: "cod", day: 15, hour: 19, minute: 50, hold: "reject", label: "bazar high_cod rejected" }));
  // The same armchair paid by MFS is not held (high_cod is for cash on delivery).
  ev.push(...orderEvents(ctx, { buyer: "01711000005", store: "market", lines: [{ product: armchair.id, qty: 1 }], method: "mfs", day: 12, hour: 10, minute: 5, label: "bazar armchair mfs" }));
  return ev;
}
