import type { Metadata } from "next";
import { Suspense } from "react";
import { PaymentFlow } from "@/frontend/components/wallet/payment-flow";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Pay a shop" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <PaymentFlow type="merchant_pay" back={{ href: "/wallet", label: "Wallet home" }} />
    </Suspense>
  );
}
