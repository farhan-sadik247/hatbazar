import type { Metadata } from "next";
import { HistoryList } from "@/frontend/components/wallet/history-list";
import { LinkButton } from "@/frontend/components/ui/button";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "History" };

export default function WalletHistoryPage() {
  return <HistoryList back={{ href: "/wallet", label: "Wallet home" }} emptyAction={<LinkButton href="/pay/send">Send money</LinkButton>} />;
}
