import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireRole } from "@/frontend/components/require-role";
import { OrdersList } from "@/frontend/components/shop/orders-list";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded on the client (RequireRole after GET /api/v1/me): nothing instant to validate on the server.
// Suspense sits outside the guard so URL reads stream on the client.
export const instant = false;
export const metadata: Metadata = { title: "My orders" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <RequireRole roles={["customer"]}>
        <OrdersList />
      </RequireRole>
    </Suspense>
  );
}
