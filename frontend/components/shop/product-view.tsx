"use client";

// One product (GET /api/v1/catalogue/:id), public. Bazar items carry the escrow note (B1).

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Minus, Plus, ShieldCheck } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { tk } from "@/frontend/lib/format";
import { STORE_PATH, type Product, type ShopStore } from "@/frontend/lib/shop-types";
import { ProductSign } from "@/frontend/components/ui/product-sign";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { Badge } from "@/frontend/components/ui/badge";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { useAddToBag } from "./use-add-to-bag";

export function ProductView({ store }: { store: ShopStore }) {
  const { id } = useParams<{ id: string }>();
  const base = STORE_PATH[store];
  const { data: p, error, loading } = useApi<Product>(/^\d+$/.test(id) ? `/api/v1/catalogue/${id}` : null);
  const [qty, setQty] = useState(1);
  const cart = useAddToBag();

  if (!/^\d+$/.test(id)) return <Notice tone="error">No such product.</Notice>;
  if (loading && !p) return <Loading label="Reading the product" />;
  if (!p) {
    return (
      <div className="max-w-xl">
        <PageHeader back={{ href: base, label: "Back to the shop" }} title="Product" />
        <ErrorNotice error={error} />
      </div>
    );
  }

  const soldOut = p.stock <= 0;
  const wrongShop = p.store !== store;

  return (
    <div>
      <PageHeader back={{ href: STORE_PATH[p.store], label: `Back to the ${p.store === "shop" ? "Store" : "Bazar"}` }} kicker={p.store_name} title={p.name} />
      {wrongShop && (
        <Notice tone="info" className="mb-4">
          This item is sold in the {p.store_name}. <Link href={`${STORE_PATH[p.store]}/p/${p.id}`}>Open it there</Link>.
        </Notice>
      )}
      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <ProductSign bn={p.bn} seed={p.id} size="lg" />
        <div className="grid gap-4">
          <p className="text-lg text-ink-2">{p.blurb}</p>
          <p className="flex items-baseline gap-2">
            <span className="stretch-narrow text-5xl font-bold">{tk(p.price)}</span>
            <span className="text-ink-3">/ {p.unit}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge tone="plain">{p.category}</Badge>
            {p.stock_note && <Badge tone={soldOut ? "no" : "hold"}>{p.stock_note}</Badge>}
          </div>
          {p.seller && (
            <Panel>
              <p className="text-sm text-ink-3">Sold by</p>
              <p className="text-lg font-semibold">{p.seller.name}</p>
              <p className="text-sm text-ink-2">
                {p.seller.city} · <span className="stretch-semi tracking-[0.04em]">{p.seller.seller_code}</span>
              </p>
            </Panel>
          )}
          {p.store === "market" && (
            <Notice tone="info" title="Your money waits in escrow">
              When you pay by MFS, the money is held by Hatbazar, not the seller. The seller is paid only after you press &quot;I received it&quot;.
            </Notice>
          )}

          {!soldOut && !wrongShop && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-field border border-line bg-surface" role="group" aria-label="Quantity">
                <button type="button" className="flex size-12 items-center justify-center disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="One less">
                  <Minus aria-hidden size={18} strokeWidth={1.75} />
                </button>
                <span className="stretch-semi w-10 text-center text-lg font-semibold" aria-live="polite">
                  {qty}
                </span>
                <button type="button" className="flex size-12 items-center justify-center disabled:opacity-40" onClick={() => setQty((q) => Math.min(20, q + 1))} disabled={qty >= 20} aria-label="One more">
                  <Plus aria-hidden size={18} strokeWidth={1.75} />
                </button>
              </div>
              <Button pending={cart.pendingId === p.id} onClick={() => void cart.add(p.id, qty)}>
                Add {qty} to bag
              </Button>
            </div>
          )}
          {cart.error && <ErrorNotice error={cart.error.failure} />}
          {cart.added && (
            <Notice tone="ok">
              In your bag: {cart.added.bag.items} item{cart.added.bag.items === 1 ? "" : "s"}, {tk(cart.added.bag.subtotal)}.{" "}
              <Link href={`${base}/bag`}>Open the bag</Link>
            </Notice>
          )}
          {p.store === "shop" && (
            <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
              <ShieldCheck aria-hidden size={16} strokeWidth={1.75} />
              Paid only after the server checks the payment. Delivery and any cash-on-delivery charge are shown at checkout.
            </p>
          )}
          <div>
            <LinkButton href={base} variant="quiet" size="sm">
              Keep shopping
            </LinkButton>
          </div>
        </div>
      </div>
    </div>
  );
}
