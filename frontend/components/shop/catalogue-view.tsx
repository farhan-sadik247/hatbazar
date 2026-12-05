"use client";

// Group 4 Bazar catalogue. Keeps the existing public catalogue API, server-side filters,
// and authenticated add-to-bag flow; this file changes presentation only.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Search, ShieldCheck, ShoppingBasket, Store, Truck } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { tk } from "@/frontend/lib/format";
import { STORE_PATH, type Catalogue, type ShopStore } from "@/frontend/lib/shop-types";
import { ProductSign } from "@/frontend/components/ui/product-sign";
import { Chip, EmptyState } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { Badge } from "@/frontend/components/ui/badge";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";
import { useAddToBag } from "./use-add-to-bag";
import { BagButton } from "./bag-button";
import { ShopGuide } from "./shop-guide";

const COPY: Record<ShopStore, { kicker: string; title: string }> = {
  shop: { kicker: "Group 3 · Hatbazar Store", title: "Store" },
  market: { kicker: "Group 4 · Hatbazar Bazar", title: "Bazar" },
};

export function CatalogueView({ store }: { store: ShopStore }) {
  const copy = COPY[store];
  const base = STORE_PATH[store];
  const isBazar = store === "market";
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [inStock, setInStock] = useState(false);
  const { data, error, loading } = useApi<Catalogue>("/api/v1/catalogue", {
    store, q, category, in_stock: inStock ? 1 : null, limit: 60,
  });
  const cart = useAddToBag();

  function search(e: FormEvent) {
    e.preventDefault();
    setQ(draft.trim());
  }

  return (
    <div className={isBazar ? "g4-marketplace" : ""}>
      {isBazar ? (
        <section className="g4-market-hero" aria-labelledby="bazar-hero-title">
          <div className="g4-market-hero-copy">
            <span className="g4-eyebrow"><Store size={15} aria-hidden /> GROUP 04 · HATBAZAR BAZAR</span>
            <h1 id="bazar-hero-title">Local finds.<br /><span>Made with care.</span></h1>
            <p>Discover products from independent makers, growers and sellers across Bangladesh. Shop directly from the Bazar with payment protection built in.</p>
            <div className="g4-hero-benefits">
              <span><ShieldCheck size={16} aria-hidden /> Escrow-protected payments</span>
              <span><Truck size={16} aria-hidden /> Delivery to your address</span>
            </div>
            <a className="g4-hero-link" href="#bazar-products">Explore the marketplace <ArrowRight size={17} aria-hidden /></a>
          </div>
          <div className="g4-market-hero-art" aria-hidden="true">
            <div className="g4-art-tile g4-art-tile-one"><span>শাড়ি</span><small>Handloom textiles</small></div>
            <div className="g4-art-tile g4-art-tile-two"><span>আম</span><small>Seasonal harvest</small></div>
            <div className="g4-art-tile g4-art-tile-three"><span>শতরঞ্জি</span><small>Local craft</small></div>
            <div className="g4-art-stamp"><BadgeCheck size={20} /><span>SHOP<br />LOCAL</span></div>
          </div>
          <div className="g4-hero-orbit g4-hero-orbit-one" aria-hidden="true" />
          <div className="g4-hero-orbit g4-hero-orbit-two" aria-hidden="true" />
        </section>
      ) : (
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div><p className="mb-1 text-sm font-semibold text-ink-3">{copy.kicker}</p><h1 className="text-5xl font-bold">{copy.title}</h1></div>
          <BagButton store={store} />
        </header>
      )}

      {isBazar && (
        <div className="g4-market-trust" aria-label="Marketplace benefits">
          <div><span className="g4-trust-icon"><ShieldCheck size={19} /></span><span><strong>Protected payments</strong><small>Money stays in escrow until delivery is confirmed.</small></span></div>
          <div><span className="g4-trust-icon"><Store size={19} /></span><span><strong>Independent sellers</strong><small>Discover makers and small businesses.</small></span></div>
          <div><span className="g4-trust-icon"><ShoppingBasket size={19} /></span><span><strong>One simple checkout</strong><small>Review your bag before placing an order.</small></span></div>
        </div>
      )}

      <ShopGuide current={store} />

      <section id="bazar-products" className={isBazar ? "g4-market-catalogue" : ""}>
        <div className="g4-catalogue-heading">
          <div><p className="g4-section-kicker">{isBazar ? "THE MARKETPLACE" : "BROWSE PRODUCTS"}</p><h2>{isBazar ? "Find something special" : "Browse the catalogue"}</h2><p>{isBazar ? "Explore the latest products from Bazar sellers." : "Search the products available in the Store."}</p></div>
          {isBazar && <BagButton store={store} />}
        </div>

        <form onSubmit={search} role="search" className={isBazar ? "g4-market-search" : "mb-4 flex max-w-xl gap-2"}>
          <div className={isBazar ? "g4-search-field" : "flex h-12 flex-1 items-center gap-2 rounded-field border-[1.5px] border-line bg-surface px-3.5 focus-within:border-neel"}>
            <Search aria-hidden size={19} strokeWidth={1.8} className="text-ink-3" />
            <label className="sr-only" htmlFor="g4-catalogue-search">Search products</label>
            <input id="g4-catalogue-search" value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 40))} placeholder={store === "shop" ? "Tea, honey, চা…" : "Search sarees, mangoes, crafts…"} className="h-full w-full bg-transparent outline-none" />
            {draft && <button type="button" className="g4-clear-search" onClick={() => { setDraft(""); setQ(""); }} aria-label="Clear search">×</button>}
          </div>
          <Button type="submit" className={isBazar ? "g4-search-submit" : ""} variant={isBazar ? "primary" : "quiet"}>Search</Button>
        </form>

        <div className={isBazar ? "g4-market-filters" : "mb-5 flex flex-wrap gap-2"} role="group" aria-label="Category">
          <Chip on={category === null} onClick={() => setCategory(null)}>All products</Chip>
          {(data?.categories ?? []).map((c) => <Chip key={c} on={category === c} onClick={() => setCategory(c)}>{c}</Chip>)}
          <Chip on={inStock} onClick={() => setInStock((v) => !v)}>In stock only</Chip>
        </div>

        <ErrorNotice error={error} className="mb-4" />
        {cart.added && (
          <Notice tone="ok" className="mb-4">
            Added to your bag: {cart.added.bag.items} item{cart.added.bag.items === 1 ? "" : "s"}, {tk(cart.added.bag.subtotal)}. <Link href={`${base}/bag`}>Open the bag</Link>
          </Notice>
        )}

        <div className="g4-results-line">
          <p>{loading && !data ? "Loading products…" : data ? `${data.rows.length} product${data.rows.length === 1 ? "" : "s"} found` : "Marketplace products"}</p>
          {q && <span>Search: “{q}”</span>}
        </div>

        {loading && !data ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} className="h-72" />)}</div>
        ) : data && data.rows.length ? (
          <ul className={isBazar ? "g4-product-grid" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-4"}>
            {data.rows.map((p) => {
              const soldOut = p.stock <= 0;
              const failure = cart.error?.productId === p.id ? cart.error.failure : null;
              return (
                <li key={p.id} className={isBazar ? "g4-product-card" : "flex flex-col rounded-[18px] border border-line bg-surface p-3"}>
                  <Link href={`${base}/p/${p.id}`} className={isBazar ? "g4-product-link" : "block text-ink no-underline"}>
                    <div className={isBazar ? "g4-product-art" : ""}>
                      <ProductSign bn={p.bn} seed={p.id} />
                      {isBazar && <span className="g4-product-category">{p.category}</span>}
                    </div>
                    <p className="mt-3 text-[15px] font-semibold leading-tight">{p.name}</p>
                  </Link>
                  {p.seller && <p className="mt-1 text-xs text-ink-3">{p.seller.name}, {p.seller.city}</p>}
                  <p className="mt-2 flex items-baseline gap-1.5"><span className="stretch-narrow text-2xl font-bold">{tk(p.price)}</span><span className="text-xs text-ink-3">/ {p.unit}</span></p>
                  <div className="mt-1 min-h-6">{p.stock_note && <Badge tone={soldOut ? "no" : "hold"}>{p.stock_note}</Badge>}</div>
                  {failure && <p className="mt-1 text-[13px] text-chili" role="alert">{failure.message}</p>}
                  <div className="mt-auto pt-3"><Button size="sm" className={isBazar ? "g4-add-button w-full" : "w-full"} disabled={soldOut} pending={cart.pendingId === p.id} onClick={() => void cart.add(p.id)}>{soldOut ? "Sold out" : "Add to bag"}</Button></div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="Nothing matches" action={<Button variant="quiet" onClick={() => { setDraft(""); setQ(""); setCategory(null); setInStock(false); }}>Show everything</Button>}>Try another word or category.</EmptyState>
        )}
      </section>
    </div>
  );
}
