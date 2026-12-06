import type { Metadata } from "next";
import { TransactionsView } from "@/frontend/components/ops/transactions-view";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Transactions" };

export default function Page() {
  return <TransactionsView />;
}
