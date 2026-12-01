import type { Metadata } from "next";
import { HoldsDesk } from "@/frontend/components/ops/holds-desk";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Holds" };

export default function Page() {
  return <HoldsDesk />;
}
