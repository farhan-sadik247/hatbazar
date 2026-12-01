import type { Metadata } from "next";
import { HistoryList } from "@/frontend/components/wallet/history-list";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Shop history" };

export default function Page() {
  return <HistoryList back={{ href: "/merchant", label: "Today" }} kicker="HatPay QR" />;
}
