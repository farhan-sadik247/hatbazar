import type { MetadataRoute } from "next";

// The installable app (docs/STACK.md §7). start_url carries ?source=app so the very first screen
// after opening it from the home screen already counts as channel "app".
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hatbazar",
    short_name: "Hatbazar",
    description: "HatPay wallet, shop QR, Store and Bazar on test money.",
    id: "/?source=app",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f1f2f6",
    theme_color: "#2b3baa",
    lang: "en",
    categories: ["finance", "shopping"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Send money", url: "/pay/send?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Pay a shop", url: "/pay/merchant?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
