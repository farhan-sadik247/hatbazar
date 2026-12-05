"use client";

// Adding to the bag needs a customer account. Signed out → sign in, then come back here.
// The server checks stock, the 20-per-line cap and the one-seller Bazar rule (POST /api/v1/bag).

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiFailure, asFailure } from "@/frontend/lib/api";
import { useSession } from "@/frontend/lib/session";
import { notifyBagChanged } from "@/frontend/lib/bag";
import type { Bag, ShopStore } from "@/frontend/lib/shop-types";

export function useAddToBag() {
  const { me } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState<{ productId: number; failure: ApiFailure } | null>(null);
  const [added, setAdded] = useState<{ productId: number; bag: Bag } | null>(null);

  async function add(productId: number, qty = 1): Promise<Bag | null> {
    setError(null);
    setAdded(null);
    if (!me) {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return null;
    }
    if (me.role !== "customer") {
      setError({ productId, failure: new ApiFailure(403, "forbidden", "Only customer accounts can buy. Sign in as a customer to use the bag.") });
      return null;
    }
    setPendingId(productId);
    try {
      const { data } = await api<{ changed: unknown } & Partial<Record<ShopStore, Bag>>>("/api/v1/bag", { body: { product_id: productId, qty } });
      const bag = data.shop ?? data.market ?? null;
      if (bag) {
        setAdded({ productId, bag });
        notifyBagChanged(bag.store, bag);
      }
      return bag;
    } catch (err) {
      setError({ productId, failure: asFailure(err) });
      return null;
    } finally {
      setPendingId(null);
    }
  }

  return { add, pendingId, error, added };
}
