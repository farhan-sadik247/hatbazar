import type { Metadata } from "next";
import { Suspense } from "react";
import { SellerDesk } from "@/frontend/components/seller/seller-desk";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Seller desk" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <SellerDesk />
    </Suspense>
  );
}
