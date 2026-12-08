"use client";

import { SectionNav } from "@/frontend/components/section-nav";
import { AGENT_NAV } from "@/frontend/lib/nav";

// Agent tabs show on every screen size (agents have no phone tab bar).
export function AgentTabs() {
  return <SectionNav items={AGENT_NAV} label="Agent desk" />;
}
