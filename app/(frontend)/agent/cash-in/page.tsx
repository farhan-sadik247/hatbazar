import type { Metadata } from "next";
import { Suspense } from "react";
import { PayPage } from "@/frontend/components/wallet/pay-page";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Cash-in" };

export default function CashInPage() {
  return (
    <Suspense fallback={<Loading />}>
      <PayPage type="cash_in" back={{ href: "/agent", label: "Agent desk" }} />
    </Suspense>
  );
}
