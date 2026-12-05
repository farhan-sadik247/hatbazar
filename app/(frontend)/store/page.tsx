import type { Metadata } from "next";
import { CatalogueView } from "@/frontend/components/shop/catalogue-view";

// Public, but the tiles depend on who is signed in (bag button), read in the browser.
export const instant = false;
export const metadata: Metadata = { title: "Store" };

export default function StorePage() {
  return <CatalogueView store="shop" />;
}
