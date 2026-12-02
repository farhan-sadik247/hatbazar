import type { ReactNode } from "react";
import { cn } from "@/frontend/lib/cn";
import { feeText, tk } from "@/frontend/lib/format";

export type FeeLine = { label: ReactNode; amount: number; /** Show "Free" for 0 (fees only). */ fee?: boolean };

/**
 * The one haldi-bordered box on a screen: amount, fee, total, all from the server's quote.
 * Extra lines (delivery, COD charge, balance after) go in `lines` before the total.
 */
export function FeeBox({ lines, total, totalLabel = "Total", footer, className }: { lines: FeeLine[]; total: number; totalLabel?: ReactNode; footer?: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-[18px] border-2 border-haldi bg-surface", className)}>
      <dl>
        {lines.map((l, i) => (
          <div key={i} className="flex justify-between gap-4 border-b border-line-soft px-[18px] py-[13px]">
            <dt className="min-w-0">{l.label}</dt>
            <dd className="stretch-semi shrink-0 whitespace-nowrap font-semibold">{l.fee ? feeText(l.amount) : tk(l.amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 bg-haldi-wash px-[18px] py-[13px] text-xl font-bold stretch-semi">
          <dt className="min-w-0">{totalLabel}</dt>
          <dd className="shrink-0 whitespace-nowrap">{tk(total)}</dd>
        </div>
      </dl>
      {footer && <div className="border-t border-line-soft px-[18px] py-3 text-sm text-ink-2">{footer}</div>}
    </div>
  );
}
