import type { Metadata } from "next";
import { OpsOrders } from "@/frontend/components/ops/ops-orders";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Orders" };

export default function Page() {
  return <OpsOrders />;
}
