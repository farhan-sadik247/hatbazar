import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterForm } from "@/frontend/components/auth/register-form";
import { Loading } from "@/frontend/components/ui/loading";

export const metadata: Metadata = { title: "Open a wallet" };

export default function RegisterPage() {
  return (
    <Suspense fallback={<Loading label="Opening the form" />}>
      <RegisterForm />
    </Suspense>
  );
}
