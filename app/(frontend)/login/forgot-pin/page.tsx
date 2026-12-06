import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPinFlow } from "@/frontend/components/auth/reset-pin-flow";
import { Loading } from "@/frontend/components/ui/loading";

export const metadata: Metadata = { title: "Reset your PIN" };

// Forgot PIN. The flow reads ?wallet=, so it renders inside Suspense (cacheComponents).
export default function ForgotPinPage() {
  return (
    <Suspense fallback={<Loading label="Opening PIN reset" />}>
      <ResetPinFlow />
    </Suspense>
  );
}
