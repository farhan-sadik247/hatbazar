import { cn } from "@/frontend/lib/cn";

/** A steady hue per product, so the same item always gets the same board colour. */
function hueFor(seed: string | number): number {
  const str = String(seed);
  let n = 0;
  for (let i = 0; i < str.length; i++) n = (n * 31 + str.charCodeAt(i)) >>> 0;
  // Golden-angle steps spread neighbouring ids (1, 2, 3 …) far apart on the colour wheel.
  let h = Math.round((n * 137.508) % 360);
  // Keep clear of the live providers' pink (≈330) and orange (≈30) bands (DESIGN.md §2).
  if (h > 305 || h < 50) h = (h + 120) % 360;
  return h;
}

/** Products have no photos: a tinted stall board with the Bangla word (চা, মধু, শাড়ি). */
export function ProductSign({ bn, seed, size = "md", className }: { bn: string; seed: string | number; size?: "sm" | "md" | "lg"; className?: string }) {
  const h = hueFor(seed);
  const box = { sm: "size-14 text-xl", md: "aspect-[4/3] w-full text-5xl", lg: "aspect-square w-full text-7xl" }[size];
  return (
    <div
      aria-hidden
      lang="bn"
      className={cn("relative flex items-center justify-center rounded-field", box, className)}
      style={{ background: `hsl(${h} 46% 90%)`, color: `hsl(${h} 52% 26%)` }}
    >
      <i className="absolute inset-2 rounded-[7px] border-[1.5px]" style={{ borderColor: `hsl(${h} 40% 70%)` }} />
      <span className="stretch-narrow font-bold leading-none">{bn}</span>
    </div>
  );
}
