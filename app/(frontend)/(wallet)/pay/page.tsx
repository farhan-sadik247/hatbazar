import type { Metadata } from "next";
import { Suspense } from "react";
import { QrLanding } from "@/frontend/components/wallet/qr-landing";
import { Loading } from "@/frontend/components/ui/loading";

// The link inside every shop's QR code: /pay?to=M-…&amount=…. It reads the URL, so it sits in Suspense.
// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Pay a shop" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <QrLanding />
    </Suspense>
  );
}
