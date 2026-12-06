"use client";

// The ops desk tabs, with the number of held payments on the Holds tab (GET /api/v1/ops/holds).
// Any screen that decides a hold calls notifyHoldsChanged() so the badge follows.

import { useEffect } from "react";
import { useApi } from "@/frontend/lib/hooks";
import { OPS_NAV } from "@/frontend/lib/nav";
import { SectionNav } from "@/frontend/components/section-nav";

const EVENT = "hb:holds-changed";

export function notifyHoldsChanged() {
  window.dispatchEvent(new Event(EVENT));
}

export function OpsNav() {
  const { data, reload } = useApi<{ count: number }>("/api/v1/ops/holds");
  useEffect(() => {
    window.addEventListener(EVENT, reload);
    return () => window.removeEventListener(EVENT, reload);
  }, [reload]);
  const items = OPS_NAV.map((i) => (i.href === "/ops/holds" && data && data.count > 0 ? { ...i, badge: data.count } : i));
  return <SectionNav items={items} label="Ops desk" />;
}
