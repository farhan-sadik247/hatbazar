import type { Metadata } from "next";
import { MerchantTodayView } from "@/frontend/components/merchant/merchant-today";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Merchant desk" };

export default function Page() {
  return <MerchantTodayView />;
}
