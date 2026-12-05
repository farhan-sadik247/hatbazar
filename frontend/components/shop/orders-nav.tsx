"use client";

// Tabs on /orders (My orders, an order, the payment check): the way back to the Store and the
// Bazar. Customers only: sellers and the ops desk also open /orders/[id] and keep their own
// back link to their desk.

import { useSession } from "@/frontend/lib/session";
import { ORDERS_NAV } from "@/frontend/lib/nav";
import { SectionNav } from "@/frontend/components/section-nav";

export function OrdersNav() {
  const { me } = useSession();
  if (me?.role !== "customer") return null;
  return <SectionNav items={ORDERS_NAV} label="Shopping" />;
}
