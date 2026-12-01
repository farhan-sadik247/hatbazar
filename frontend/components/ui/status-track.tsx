import { Check } from "lucide-react";
import { cn } from "@/frontend/lib/cn";
import { dateTime, orderStatus } from "@/frontend/lib/format";

export type OrderEvent = { at: string; status: string; actor?: string | null; note?: string | null };

/**
 * Four steps for an order: Paid (or Placed for cash on delivery), Packed, Out for delivery,
 * Delivered, each with the time from the order's history (GET /api/v1/orders/:id).
 */
export function StatusTrack({ status, method, history }: { status: string; method: "mfs" | "cod" | string; history: OrderEvent[] }) {
  const first = method === "cod" ? "placed" : "paid";
  const steps = [first, "packed", "out_for_delivery", "delivered"];
  const at = new Map<string, string>();
  for (const e of history) if (!at.has(e.status)) at.set(e.status, e.at);
  const reached = steps.map((s) => at.has(s));
  const stopped = status === "cancelled" || status === "refunded";

  return (
    <div>
      <ol className="grid grid-cols-4 gap-1.5" aria-label="Order progress">
        {steps.map((s, i) => {
          const done = reached[i];
          const now = done && !reached[i + 1] && !stopped;
          return (
            <li key={s} aria-current={now ? "step" : undefined} className={cn("border-t-[3px] pt-2", done ? (now ? "border-haldi" : "border-neel") : "border-line")}>
              <span className={cn("flex items-center gap-1 text-sm", done ? "font-semibold text-ink" : "text-ink-3")}>
                {done && !now && <Check aria-hidden size={15} strokeWidth={2} className="text-neel" />}
                {orderStatus(s)}
              </span>
              <span className="block text-xs text-ink-3">{done ? dateTime(at.get(s)) : "Not yet"}</span>
            </li>
          );
        })}
      </ol>
      {stopped && (
        <p className="mt-3 text-sm text-ink-2">
          {orderStatus(status)} on {dateTime(at.get(status))}.
        </p>
      )}
    </div>
  );
}
