import type { Metadata } from "next";
import { QrCardView } from "@/frontend/components/merchant/qr-card";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "QR card" };

export default function Page() {
  return <QrCardView />;
}
