// The site's main links by who is signed in: one list for the header (desktop), the mobile menu
// and the footer, so they never drift apart.

import type { Me } from "./session";

export type SiteLink = { href: string; label: string; match: (path: string) => boolean };

const under = (...roots: string[]) => (p: string) => roots.some((r) => p === r || p.startsWith(r + "/"));

export const SHOP_LINKS: SiteLink[] = [
  { href: "/store", label: "Store", match: under("/store") },
  { href: "/bazar", label: "Bazar", match: under("/bazar") },
];

export const FEES_LINK: SiteLink = { href: "/fees", label: "Fees, limits and rules", match: under("/fees") };

const DESK: Record<Exclude<Me["role"], "customer">, SiteLink> = {
  agent: { href: "/agent", label: "Agent desk", match: under("/agent") },
  merchant: { href: "/merchant", label: "Merchant desk", match: under("/merchant") },
  seller: { href: "/seller", label: "Seller desk", match: under("/seller") },
  admin: { href: "/ops", label: "Ops desk", match: under("/ops") },
};

/**
 *   customer   → Wallet, Store, Bazar, My orders
 *   other role → their desk, Store, Bazar
 *   signed out → Store, Bazar, Fees
 */
export function mainLinks(me: Me | null): SiteLink[] {
  if (!me) return [...SHOP_LINKS, { ...FEES_LINK, label: "Fees" }];
  if (me.role === "customer") {
    return [
      { href: "/wallet", label: "Wallet", match: under("/wallet", "/pay", "/txn") },
      ...SHOP_LINKS,
      { href: "/orders", label: "My orders", match: under("/orders", "/mock-pay") },
    ];
  }
  return [DESK[me.role], ...SHOP_LINKS];
}
