import type { Metadata } from "next";
import { CatalogueView } from "@/frontend/components/shop/catalogue-view";

// Public, but the tiles depend on who is signed in (bag button), read in the browser.
export const instant = false;
export const metadata: Metadata = { title: "Bazar" };

export default function BazarPage() {
  return <CatalogueView store="market" />;
}
