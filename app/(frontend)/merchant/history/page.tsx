import type { Metadata } from "next";
import { MerchantHistory } from "@/frontend/components/merchant/merchant-history";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "History" };

export default function Page() {
  return <MerchantHistory />;
}