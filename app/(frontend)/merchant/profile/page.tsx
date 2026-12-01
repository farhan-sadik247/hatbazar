import type { Metadata } from "next";
import { ProfileView } from "@/frontend/components/wallet/profile-view";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Profile" };

export default function Page() {
  return <ProfileView kicker="HatPay QR" />;
}
