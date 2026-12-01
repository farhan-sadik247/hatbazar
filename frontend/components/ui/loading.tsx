import { LoaderCircle } from "lucide-react";
import { cn } from "@/frontend/lib/cn";

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle aria-hidden size={18} strokeWidth={1.75} className={cn("animate-spin", className)} />;
}

/** A quiet placeholder while a screen reads from the server. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-10 text-ink-3">
      <Spinner />
      <span>{label}…</span>
    </div>
  );
}

/** Grey bars in the shape of the content to come. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-lg bg-line-soft", className)} />;
}
