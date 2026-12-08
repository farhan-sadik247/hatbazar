"use client";

import { useEffect } from "react";
import { readQrLink } from "./payment-helpers";

export const QR_STASH_KEY = "hb_pay_link";

/**
 * A shop's QR link is /pay?to=…&amount=…. If the customer is signed out, the page guard sends them
 * to sign-in and back to /pay WITHOUT the query. This keeps the two safe values for that round trip
 * (see <QrLanding>, which puts them back). It sits outside the guard so it also runs signed out.
 * Only a shop code and a whole-taka amount are kept; nothing secret.
 */
export function QrLinkKeeper() {
  useEffect(() => {
    if (window.location.pathname !== "/pay") return;
    const p = new URLSearchParams(window.location.search);
    const link = readQrLink(p.get("to"), p.get("amount"));
    if (!link.to) return;
    try {
      sessionStorage.setItem(QR_STASH_KEY, JSON.stringify({ ...link, at: Date.now() }));
    } catch {
      // Storage can be blocked; the link then simply opens empty after sign-in.
    }
  }, []);
  return null;
}
