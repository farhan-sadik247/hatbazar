import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/frontend/lib/cn";
import { tk } from "@/frontend/lib/format";

/** Page title with an optional kicker (group / role), lead line, back link and actions. */
export function PageHeader({ title, kicker, lead, back, actions }: { title: ReactNode; kicker?: ReactNode; lead?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm font-medium no-underline hover:underline">
            <ChevronLeft aria-hidden size={18} strokeWidth={1.75} />
            {back.label}
          </Link>
        )}
        {kicker && <p className="mb-1 text-sm font-semibold text-ink-3">{kicker}</p>}
        <h1 className="text-[2.6rem] font-bold sm:text-5xl">{title}</h1>
        {lead && <p className="mt-2 max-w-2xl text-ink-2">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** White card with a line border, no shadow. */
export function Panel({ title, actions, children, className, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("rounded-[18px] border border-line bg-surface", flush ? "overflow-hidden" : "p-5", className)}>
      {(title || actions) && (
        <div className={cn("mb-3 flex items-center justify-between gap-3", flush && "mb-0 border-b border-line px-5 py-4")}>
          {title && <h2 className="text-[19px] font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Label, big number, one-line note. `dark` for the number that matters most on the page. */
export function StatCard({ label, value, note, dark }: { label: ReactNode; value: ReactNode; note?: ReactNode; dark?: boolean }) {
  return (
    <div className={cn("rounded-[18px] border p-5", dark ? "border-ink-fill bg-ink-fill text-white" : "border-line bg-surface")}>
      <p className={cn("text-sm font-medium", dark ? "text-[#c9cff3]" : "text-ink-3")}>{label}</p>
      <div className="mt-1 stretch-narrow text-4xl font-bold leading-none">{value}</div>
      {note && <p className={cn("mt-2 text-[13px]", dark ? "text-[#c9cff3]" : "text-ink-3")}>{note}</p>}
    </div>
  );
}

/** A big amount, e.g. a balance: small "Tk", condensed figures. */
export function Money({ amount, className }: { amount: number; className?: string }) {
  const text = tk(amount);
  const neg = text.startsWith("−");
  return (
    <span className={cn("stretch-narrow font-bold leading-none tracking-[-0.01em]", className)}>
      {neg && "−"}
      <small className="mr-[0.15em] text-[0.45em] font-semibold text-ink-3">Tk</small>
      {text.replace(/^−?Tk /, "")}
    </span>
  );
}

/** Tells the user what to do next when a list is empty (DESIGN.md §5). */
export function EmptyState({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-[18px] border border-dashed border-line px-6 py-10 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-ink-2">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** Wraps a wide table so it scrolls sideways on phones. */
export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto rounded-[18px] border border-line bg-surface">{children}</div>;
}

/** Filter chip; `on` is the selected one. */
export function Chip({ on, children, ...rest }: { on?: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn("inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-medium", on ? "border-ink-fill bg-ink-fill text-white dark:border-neel-fill dark:bg-neel-fill" : "border-line bg-surface text-ink-2 hover:bg-paper")}
      {...rest}
    >
      {children}
    </button>
  );
}
