import type { Metadata } from "next";
import { Suspense } from "react";
import { PayPage } from "@/frontend/components/wallet/pay-page";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Pay a shop" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <PayPage type="merchant_pay" back={{ href: "/wallet", label: "Wallet home" }} />
    </Suspense>
  );
}
