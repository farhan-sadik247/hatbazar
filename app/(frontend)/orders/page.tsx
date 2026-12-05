import type { Metadata } from "next";
import { PageHeader } from "@/frontend/components/ui/layout";

// Placeholder until the screen lands in its own Group 3 pull request.
export const instant = false;
export const metadata: Metadata = { title: "My orders" };

export default function Page() {
  return <PageHeader kicker="Orders" title="My orders" lead="Coming soon" />;
}
