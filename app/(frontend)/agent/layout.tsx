import { RequireRole } from "@/frontend/components/require-role";
import { AgentTabs } from "@/frontend/components/agent/agent-tabs";

// Group 1: the agent desk, every page under /agent. Agents only.
export default function AgentLayout({ children }: LayoutProps<"/agent">) {
  return (
    <RequireRole roles={["agent"]}>
      <AgentTabs />
      {children}
    </RequireRole>
  );
}
