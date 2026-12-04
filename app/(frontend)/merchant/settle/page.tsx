import type { Metadata } from "next";
import { PageHeader } from "@/frontend/components/ui/layout";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Settle now" };

export default function Page() {
  return <PageHeader kicker="Merchant desk" title="Settle now" lead="Coming soon" />;
}