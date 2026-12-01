import { RequireRole } from "@/frontend/components/require-role";
import { SectionNav } from "@/frontend/components/section-nav";
import { AGENT_NAV } from "@/frontend/lib/nav";

// Group 1, agent side: Hatbazar Point agents only.
export default function AgentLayout({ children }: LayoutProps<"/agent">) {
  return (
    <RequireRole roles={["agent"]}>
      <SectionNav items={AGENT_NAV} label="Agent desk" />
      {children}
    </RequireRole>
  );
}
