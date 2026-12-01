import type { Metadata } from "next";
import { OpsOverview } from "@/frontend/components/ops/ops-overview";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Ops desk" };

export default function Page() {
  return <OpsOverview />;
}
