import type { Metadata } from "next";
import { FeesView } from "@/frontend/components/fees-view";

export const metadata: Metadata = { title: "Fees, limits and rules" };

export default function FeesPage() {
  return <FeesView />;
}
