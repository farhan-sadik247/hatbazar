"use client";

// The installable app on the browser side (docs/STACK.md §7):
//   * channel: "app" when running installed (display-mode: standalone, or iOS navigator.standalone)
//     or opened with ?source=app; otherwise "web". Written to the hb_channel cookie, which the server
//     reads when it records a payment's channel (backend/lib/core/session.ts channel()).
//   * the install prompt where the browser offers one (Chrome / Edge / Android), kept for /app.

import { useEffect, useState } from "react";

export type Channel = "app" | "web";

const COOKIE = "hb_channel";
// Once opened as the app, a ?source=app visit keeps counting as app for this tab.
const TAB_KEY = "hb_source_app";

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

export function currentChannel(): Channel {
  if (isStandalone()) return "app";
  try {
    if (new URLSearchParams(location.search).get("source") === "app") sessionStorage.setItem(TAB_KEY, "1");
    if (sessionStorage.getItem(TAB_KEY) === "1") return "app";
  } catch {
    /* storage blocked: fall back to the display mode only */
  }
  return "web";
}

/** Writes the channel cookie (one year, whole site, not secret: the server only uses it as a label). */
export function writeChannelCookie(channel: Channel = currentChannel()): Channel {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${channel}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  return channel;
}

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep it for the Install button on /app
    deferred = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

/** For /app: whether this browser offers an install prompt right now, and a function to show it. */
export function useInstallPrompt() {
  const [canInstall, setCanInstall] = useState(() => deferred !== null);
  useEffect(() => {
    const on = () => setCanInstall(deferred !== null);
    listeners.add(on);
    on();
    return () => {
      listeners.delete(on);
    };
  }, []);
  async function install(): Promise<"accepted" | "dismissed" | "unavailable"> {
    if (!deferred) return "unavailable";
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    setCanInstall(false);
    return outcome;
  }
  return { canInstall, install };
}
