// Group 3's seed scenarios: Hatbazar Store orders over the 21 days, through the real checkout,
// payment and delivery functions. Planted cases so each shop rule fires on purpose.
import { orderEvents, type OrderPlan } from "./orders";
import type { SeedContext, SeedEvent } from "./index";

const CUSTOMERS = Array.from({ length: 12 }, (_, i) => `017110000${String(i + 1).padStart(2, "0")}`);

export function storeEvents(ctx: SeedContext): SeedEvent[] {
  const { pick, between, chance, rnd } = ctx;
  // Everyday Store items (not the "only 3 left" gur or the sold-out net, which stay as they are for Postman).
  const items = ctx.products.filter((p) => p.store === "shop" && !["Khejur gur", "Mosquito net, double bed"].includes(p.name));
  const ev: SeedEvent[] = [];
  let n = 0;

  for (let day = 0; day < ctx.days; day++) {
    const orders = between(12, 15);
    for (let k = 0; k < orders; k++) {
      const lines = [...new Set(Array.from({ length: between(1, 3) }, () => pick(items).id))].map((product) => ({ product, qty: between(1, 3) }));
      const method = chance(0.7) ? "mfs" : "cod";
      const r = rnd();
      const plan: OrderPlan = {
        buyer: pick(CUSTOMERS),
        store: "shop",
        lines,
        method,
        day,
        hour: between(9, 21),
        minute: between(0, 59),
        payments: method === "mfs" ? (r < 0.07 ? ["decline", "normal"] : r < 0.11 ? ["short", "normal"] : r < 0.14 ? "abandon" : ["normal"]) : undefined,
        hold: "release",
        ending: method === "cod" && chance(0.08) ? "cancel_before_packing" : chance(0.05) ? "refund_after_delivery" : "delivered",
        label: `store#${++n}`,
      };
      ev.push(...orderEvents(ctx, plan));
    }
  }

  // ---- Planted ----
  // checkout_velocity: a buyer makes 5 payment attempts before paying; the 6th is held. Released (day 11).
  ev.push(...orderEvents(ctx, { buyer: "01711000006", store: "shop", lines: [{ product: items[0].id, qty: 2 }], method: "mfs", day: 11, hour: 20, minute: 5, extraAttempts: 5, payments: ["normal"], hold: "release", label: "store velocity released" }));
  // checkout_velocity left on the holds desk for the demo (day 18).
  ev.push(...orderEvents(ctx, { buyer: "01711000010", store: "shop", lines: [{ product: items[1].id, qty: 1 }], method: "mfs", day: 18, hour: 21, minute: 10, extraAttempts: 6, payments: ["normal"], hold: "leave", label: "store velocity held" }));
  // amount_mismatch twice in a row, then paid (day 4).
  ev.push(...orderEvents(ctx, { buyer: "01711000008", store: "shop", lines: [{ product: items[2].id, qty: 3 }], method: "mfs", day: 4, hour: 12, minute: 40, payments: ["short", "short", "normal"], label: "store short twice" }));
  // A refund before delivery (day 9).
  ev.push(...orderEvents(ctx, { buyer: "01711000003", store: "shop", lines: [{ product: items[3].id, qty: 2 }], method: "mfs", day: 9, hour: 16, minute: 20, ending: "refund_before_delivery", label: "store refund early" }));
  return ev;
}
