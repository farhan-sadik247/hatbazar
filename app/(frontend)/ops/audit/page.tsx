import type { Metadata } from "next";
import { AuditView } from "@/frontend/components/ops/audit-view";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Audit log" };

export default function Page() {
  return <AuditView />;
}
