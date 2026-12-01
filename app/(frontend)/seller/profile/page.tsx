import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileView } from "@/frontend/components/wallet/profile-view";
import { Loading } from "@/frontend/components/ui/loading";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Profile" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <ProfileView kicker="Bazar seller" />
    </Suspense>
  );
}
