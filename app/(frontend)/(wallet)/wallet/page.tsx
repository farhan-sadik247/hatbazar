import type { Metadata } from "next";
import { WalletHome } from "@/frontend/components/wallet/wallet-home";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Wallet" };

export default function WalletPage() {
  return <WalletHome />;
}
