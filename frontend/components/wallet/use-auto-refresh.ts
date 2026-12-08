"use client";

import { useEffect } from "react";

const POLL_MS = 15_000;

/** Calls `reload` when the tab comes back into view and every 15 s while it is visible. */
export function useAutoRefresh(reload: () => void) {
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", tick);
    const timer = setInterval(tick, POLL_MS);
    return () => {
      document.removeEventListener("visibilitychange", tick);
      clearInterval(timer);
    };
  }, [reload]);
}
