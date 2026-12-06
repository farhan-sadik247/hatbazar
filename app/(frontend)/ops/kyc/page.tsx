import type { Metadata } from "next";
import { KycView } from "@/frontend/components/ops/kyc-view";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "KYC" };

export default function Page() {
  return <KycView />;
}
