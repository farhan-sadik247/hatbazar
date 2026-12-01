import type { Metadata } from "next";
import { ReconciliationView } from "@/frontend/components/ops/reconciliation-view";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Reconciliation" };

export default function Page() {
  return <ReconciliationView />;
}
