import { RequireRole } from "@/frontend/components/require-role";
import { AGENT_NAV, SectionNav } from "@/frontend/components/section-nav";

// Group 1, agent side: Hatbazar Point agents only.
export default function AgentLayout({ children }: LayoutProps<"/agent">) {
  return (
    <RequireRole roles={["agent"]}>
      <SectionNav items={AGENT_NAV} label="Agent desk" />
      {children}
    </RequireRole>
  );
}
