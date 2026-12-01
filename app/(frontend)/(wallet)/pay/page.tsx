import type { Metadata } from "next";
import { Suspense } from "react";
import { QrLanding } from "@/frontend/components/wallet/pay-page";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Pay a shop" };

// The link inside every shop QR: /pay?to=M-…&amount=…
export default function QrPayPage() {
  return (
    <Suspense fallback={<Loading />}>
      <QrLanding />
    </Suspense>
  );
}
