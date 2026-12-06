import type { Metadata } from "next";
import { Suspense } from "react";
import { SellerOrders } from "@/frontend/components/seller/seller-orders";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Seller orders" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <SellerOrders />
    </Suspense>
  );
}
