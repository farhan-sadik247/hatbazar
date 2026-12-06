import { RequireRole } from "@/frontend/components/require-role";
import { OpsNav } from "@/frontend/components/ops/ops-nav";

// The ops desk (admin, 01511000001 in the seed). Every API behind it checks the role again.
export default function OpsLayout({ children }: LayoutProps<"/ops">) {
  return (
    <RequireRole roles={["admin"]}>
      <OpsNav />
      {children}
    </RequireRole>
  );
}
