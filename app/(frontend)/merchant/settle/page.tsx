import type { Metadata } from "next";
import { SettleFlow } from "@/frontend/components/merchant/settle-flow";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Settle now" };

export default function Page() {
  return <SettleFlow />;
}
