import type { Metadata } from "next";
import { AgentDesk } from "@/frontend/components/agent/agent-desk";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Agent desk" };

export default function AgentPage() {
  return <AgentDesk />;
}
