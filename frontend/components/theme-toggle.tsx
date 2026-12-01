"use client";

// The light / dark switch in the header. A real switch (role="switch", aria-checked) with a
// sun and a moon in the knob; the choice is kept for next time (frontend/lib/theme.ts).
// The server cannot know the theme, so it renders the light position and the switch
// corrects itself on the client right after hydration.

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { currentTheme, setTheme, subscribeTheme } from "@/frontend/lib/theme";
import { cn } from "@/frontend/lib/cn";

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => "light" as const);
  const dark = theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={cn("relative inline-flex h-8 w-[3.75rem] shrink-0 items-center rounded-full border border-line bg-paper transition-colors", className)}
    >
      <Sun aria-hidden size={14} strokeWidth={2} className={cn("absolute left-2 transition-opacity", dark ? "opacity-60 text-ink-3" : "opacity-0")} />
      <Moon aria-hidden size={14} strokeWidth={2} className={cn("absolute right-2 transition-opacity", dark ? "opacity-0" : "opacity-60 text-ink-3")} />
      <span
        aria-hidden
        className={cn(
          "absolute top-[3px] flex size-6 items-center justify-center rounded-full shadow-sm transition-transform duration-200",
          dark ? "translate-x-[30px] bg-neel-fill text-white" : "translate-x-[3px] bg-surface text-haldi-deep",
        )}
      >
        {dark ? <Moon size={14} strokeWidth={2} /> : <Sun size={14} strokeWidth={2} />}
      </span>
    </button>
  );
}
