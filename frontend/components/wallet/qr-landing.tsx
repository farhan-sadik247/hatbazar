"use client";

// /pay?to=M-…&amount=…: the page a shop's QR code opens. It fills the Pay a shop flow; the customer
// still presses Continue, sees the fee screen and types the PIN. If they had to sign in first, the
// guard drops the query, so the two safe values kept by <QrLinkKeeper> are put back here.

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Notice } from "@/frontend/components/ui/notice";
import { PaymentFlow } from "./payment-flow";
import { readQrLink } from "./payment-helpers";
import { QR_STASH_KEY } from "./qr-link-keeper";

const STASH_MAX_AGE_MS = 30 * 60 * 1000;

export function QrLanding() {
  const params = useSearchParams();
  const router = useRouter();
  const link = readQrLink(params.get("to"), params.get("amount"));

  useEffect(() => {
    if (link.to) return;
    try {
      const raw = sessionStorage.getItem(QR_STASH_KEY);
      if (!raw) return;
      sessionStorage.removeItem(QR_STASH_KEY);
      const kept = JSON.parse(raw) as { to?: string; amount?: string; at?: number };
      if (typeof kept.at !== "number" || Date.now() - kept.at > STASH_MAX_AGE_MS) return;
      const again = readQrLink(kept.to, kept.amount);
      if (!again.to) return;
      const q = new URLSearchParams({ to: again.to });
      if (again.amount) q.set("amount", again.amount);
      router.replace(`/pay?${q.toString()}`);
    } catch {
      // Storage blocked or unreadable: the form just opens empty.
    }
  }, [link.to, router]);

  return (
    <>
      {link.to && (
        <Notice tone="info" className="mb-4 max-w-xl">
          You opened a shop&apos;s QR link. Check the shop and the amount on the next screen before you pay.
        </Notice>
      )}
      {/* A new link means a new flow: the key throws away any state kept from another link. */}
      <PaymentFlow key={`${link.to}|${link.amount}`} type="merchant_pay" initialTo={link.to} initialAmount={link.amount} back={{ href: "/wallet", label: "Wallet home" }} />
    </>
  );
}
