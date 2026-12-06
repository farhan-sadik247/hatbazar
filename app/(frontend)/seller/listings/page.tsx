import type { Metadata } from "next";
import { Suspense } from "react";
import { ListingsView } from "@/frontend/components/seller/listings-view";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Listings" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <ListingsView />
    </Suspense>
  );
}
