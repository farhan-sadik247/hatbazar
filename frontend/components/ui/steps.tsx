import { cn } from "@/frontend/lib/cn";

const DEFAULT = ["Details", "Fee and total", "PIN", "Result"];

/** Payment progress: done = neel, current = haldi (DESIGN.md §3 Steps). `current` is 0-based. */
export function Steps({ current, labels = DEFAULT }: { current: number; labels?: string[] }) {
  return (
    <ol className="mb-4 flex gap-1.5" aria-label="Steps">
      {labels.map((l, i) => (
        <li
          key={l}
          aria-current={i === current ? "step" : undefined}
          className={cn(
            "flex-1 border-t-[3px] pt-[7px] text-[11px]",
            i < current && "border-neel text-ink-2",
            i === current && "border-haldi font-semibold text-ink",
            i > current && "border-line text-ink-3",
          )}
        >
          {l}
        </li>
      ))}
    </ol>
  );
}
