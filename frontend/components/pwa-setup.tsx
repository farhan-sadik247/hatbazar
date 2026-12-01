"use client";

// Runs once per page load (root layout): writes the hb_channel cookie and registers the service
// worker. The worker is registered only in a production build on a secure origin (HTTPS, or
// localhost under `npm start`): in `npm run dev` a worker would hold on to development files.

import { useEffect } from "react";
import { writeChannelCookie } from "@/frontend/lib/pwa";

export function PwaSetup() {
  useEffect(() => {
    writeChannelCookie();
    const standalone = window.matchMedia("(display-mode: standalone)");
    const onChange = () => writeChannelCookie();
    standalone.addEventListener("change", onChange);

    if (process.env.NODE_ENV === "production" && window.isSecureContext && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
        /* the site works the same without it; installing just needs it */
      });
    }
    return () => standalone.removeEventListener("change", onChange);
  }, []);
  return null;
}
