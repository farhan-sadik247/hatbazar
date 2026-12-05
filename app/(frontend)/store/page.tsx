import type { Metadata } from "next";
import { PageHeader } from "@/frontend/components/ui/layout";

// Placeholder until the screen lands in its own Group 3 pull request.
export const instant = false;
export const metadata: Metadata = { title: "Store" };

export default function Page() {
  return <PageHeader kicker="Hatbazar Store" title="Store" lead="Coming soon" />;
}
