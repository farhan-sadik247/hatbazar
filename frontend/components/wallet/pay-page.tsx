"use client";

// Route glue for the payment screens: reads ?to= and ?amount= (from a shop's QR link) and
// starts the shared PaymentFlow. Also the /pay landing for QR scans.

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PaymentFlow, type PaymentType } from "./payment-flow";
import { Loading } from "@/frontend/components/ui/loading";

export function PayPage({ type, back }: { type: PaymentType; back: { href: string; label: string } }) {
  const params = useSearchParams();
  const to = (params.get("to") ?? "").toUpperCase().replace(/[^AM0-9-]/g, "").slice(0, 13);
  const amount = (params.get("amount") ?? "").replace(/\D/g, "").slice(0, 7);
  // key: a new QR link while on the page starts a fresh flow.
  return <PaymentFlow key={`${to}|${amount}`} type={type} initialTo={to} initialAmount={amount} back={back} />;
}

/** /pay?to=M-…&amount=… is what a shop's QR encodes: send it to the pay-a-shop screen. */
export function QrLanding() {
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    const qs = new URLSearchParams();
    const to = params.get("to");
    const amount = params.get("amount");
    if (to) qs.set("to", to);
    if (amount) qs.set("amount", amount);
    router.replace(`/pay/merchant${qs.size ? `?${qs}` : ""}`);
  }, [params, router]);
  return <Loading label="Opening pay a shop" />;
}
