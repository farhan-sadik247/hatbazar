"use client";

// S1 (Store) and the Bazar catalogue: GET /api/v1/catalogue, public. Search, category and
// "in stock" are sent to the server as filters; tiles show what it returns.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { tk } from "@/frontend/lib/format";
import { STORE_PATH, type Catalogue, type ShopStore } from "@/frontend/lib/shop-types";
import { ProductSign } from "@/frontend/components/ui/product-sign";
import { Chip, EmptyState, PageHeader } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { Badge } from "@/frontend/components/ui/badge";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";
import { useAddToBag } from "./use-add-to-bag";
import { BagButton } from "./bag-button";
import { ShopGuide } from "./shop-guide";
import { BazarHero } from "./bazar-hero";

// What each shop is for is said once, in the guide under the title (ShopGuide).
const COPY: Record<ShopStore, { kicker: string; title: string }> = {
  shop: { kicker: "Group 3 · Hatbazar Store", title: "Store" },
  market: { kicker: "Group 4 · Hatbazar Bazar", title: "Bazar" },
};

export function CatalogueView({ store }: { store: ShopStore }) {
  const copy = COPY[store];
  const base = STORE_PATH[store];
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [inStock, setInStock] = useState(false);
  const { data, error, loading } = useApi<Catalogue>("/api/v1/catalogue", { store, q, category, in_stock: inStock ? 1 : null, limit: 60 });
  const cart = useAddToBag();

  function search(e: FormEvent) {
    e.preventDefault();
    setQ(draft.trim());
  }

  return (
    <div>
      {store === "market" ? (
        <BazarHero />
      ) : (
        <PageHeader
          kicker={copy.kicker}
          title={copy.title}
          actions={<BagButton store={store} />}
        />
      )}
      <ShopGuide current={store} />

      <form id={store === "market" ? "bazar-products" : undefined} onSubmit={search} role="search" className="mb-4 flex max-w-xl scroll-mt-6 gap-2">
        <label className="flex h-12 flex-1 items-center gap-2 rounded-field border-[1.5px] border-line bg-surface px-3.5 focus-within:border-neel">
          <Search aria-hidden size={18} strokeWidth={1.75} className="text-ink-3" />
          <span className="sr-only">Search</span>
          <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 40))} placeholder={store === "shop" ? "Tea, honey, চা…" : "Saree, mango, শাড়ি…"} className="h-full w-full bg-transparent outline-none" />
        </label>
        <Button type="submit" variant="quiet">
          Search
        </Button>
      </form>

      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Category">
        <Chip on={category === null} onClick={() => setCategory(null)}>
          All
        </Chip>
        {(data?.categories ?? []).map((c) => (
          <Chip key={c} on={category === c} onClick={() => setCategory(c)}>
            {c}
          </Chip>
        ))}
        <Chip on={inStock} onClick={() => setInStock((v) => !v)}>
          In stock only
        </Chip>
      </div>

      <ErrorNotice error={error} className="mb-4" />
      {cart.added && (
        <Notice tone="ok" className="mb-4">
          Added to your bag: {cart.added.bag.items} item{cart.added.bag.items === 1 ? "" : "s"}, {tk(cart.added.bag.subtotal)}. <Link href={`${base}/bag`}>Open the bag</Link>
        </Notice>
      )}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-72" />
          ))}
        </div>
      ) : data && data.rows.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {data.rows.map((p) => {
            const soldOut = p.stock <= 0;
            const failure = cart.error?.productId === p.id ? cart.error.failure : null;
            return (
              <li key={p.id} className="flex flex-col rounded-[18px] border border-line bg-surface p-3">
                <Link href={`${base}/p/${p.id}`} className="block text-ink no-underline">
                  <ProductSign bn={p.bn} seed={p.id} />
                  <p className="mt-3 text-[15px] font-semibold leading-tight">{p.name}</p>
                </Link>
                {p.seller && (
                  <p className="mt-0.5 text-xs text-ink-3">
                    {p.seller.name}, {p.seller.city}
                  </p>
                )}
                <p className="mt-1 flex items-baseline gap-1.5">
                  <span className="stretch-narrow text-2xl font-bold">{tk(p.price)}</span>
                  <span className="text-xs text-ink-3">/ {p.unit}</span>
                </p>
                <div className="mt-1 min-h-6">{p.stock_note && <Badge tone={soldOut ? "no" : "hold"}>{p.stock_note}</Badge>}</div>
                {failure && <p className="mt-1 text-[13px] text-chili" role="alert">{failure.message}</p>}
                <div className="mt-auto pt-3">
                  <Button size="sm" className="w-full" disabled={soldOut} pending={cart.pendingId === p.id} onClick={() => void cart.add(p.id)}>
                    {soldOut ? "Sold out" : "Add to bag"}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="Nothing matches" action={<Button variant="quiet" onClick={() => { setDraft(""); setQ(""); setCategory(null); setInStock(false); }}>Show everything</Button>}>
          Try another word or category.
        </EmptyState>
      )}
    </div>
  );
}
