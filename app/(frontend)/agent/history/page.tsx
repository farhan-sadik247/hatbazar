import type { Metadata } from "next";
import { HistoryList } from "@/frontend/components/wallet/history-list";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Agent history" };

export default function AgentHistoryPage() {
  return <HistoryList back={{ href: "/agent", label: "Agent desk" }} kicker="Agent desk" />;
}
