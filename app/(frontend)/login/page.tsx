import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginFlow } from "@/frontend/components/auth/login-flow";
import { Loading } from "@/frontend/components/ui/loading";

export const metadata: Metadata = { title: "Sign in" };

// W1 + W2. The flow reads ?next= and ?wallet=, so it renders inside Suspense (cacheComponents).
export default function LoginPage() {
  return (
    <Suspense fallback={<Loading label="Opening sign-in" />}>
      <LoginFlow />
    </Suspense>
  );
}
