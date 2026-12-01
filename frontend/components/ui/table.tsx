import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/frontend/lib/cn";
import { Button } from "./button";

/** A wide table that scrolls sideways on phones (DESIGN.md table styles). */
export function DataTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-[18px] border border-line bg-surface", className)}>
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}

export function Th({ className, num, ...rest }: ThHTMLAttributes<HTMLTableCellElement> & { num?: boolean }) {
  return <th className={cn("border-b border-line bg-[#fafbfd] px-3 py-2.5 text-left text-[12.5px] font-semibold whitespace-nowrap text-ink-3", num && "text-right", className)} {...rest} />;
}

export function Td({ className, num, ...rest }: TdHTMLAttributes<HTMLTableCellElement> & { num?: boolean }) {
  return <td className={cn("border-b border-line-soft px-3 py-2.5 align-top", num && "stretch-semi text-right whitespace-nowrap", className)} {...rest} />;
}

/** "Rows 51–100 of 1,372" with previous / next, for endpoints that take limit and offset. */
export function Pager({ total, limit, offset, onChange, pending }: { total: number; limit: number; offset: number; onChange: (offset: number) => void; pending?: boolean }) {
  if (total <= limit && offset === 0) return <p className="mt-3 text-[13px] text-ink-3">{total.toLocaleString("en-IN")} row{total === 1 ? "" : "s"}</p>;
  const last = Math.min(offset + limit, total);
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <p className="text-[13px] text-ink-3">
        Rows {total === 0 ? 0 : offset + 1}–{last} of {total.toLocaleString("en-IN")}
      </p>
      <div className="flex gap-2">
        <Button variant="quiet" size="sm" disabled={offset === 0 || pending} onClick={() => onChange(Math.max(0, offset - limit))} icon={<ChevronLeft aria-hidden size={16} strokeWidth={1.75} />}>
          Previous
        </Button>
        <Button variant="quiet" size="sm" disabled={last >= total || pending} onClick={() => onChange(offset + limit)}>
          Next
          <ChevronRight aria-hidden size={16} strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  );
}
