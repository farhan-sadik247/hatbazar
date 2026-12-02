"use client";

// The bag (GET /api/v1/bag?store=…). Quantity changes go to PATCH /api/v1/bag/:product_id and the
// answer replaces the bag shown; the server explains any line that must change before checkout.

import { useState } from "react";
import Link from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { tk } from "@/frontend/lib/format";
import { notifyBagChanged } from "@/frontend/lib/bag";
import { STORE_PATH, type Bag, type Bags, type ShopStore } from "@/frontend/lib/shop-types";
import { ProductSign } from "@/frontend/components/ui/product-sign";
import { EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

export function BagView({ store }: { store: ShopStore }) {
  const base = STORE_PATH[store];
  const loaded = useApi<Bags>("/api/v1/bag", { store });
  const [override, setOverride] = useState<Bag | null>(null);
  const [busy, setBusy] = useState<number | "all" | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const bag = override ?? loaded.data?.[store] ?? null;

  async function setQty(productId: number, qty: number) {
    setBusy(productId);
    setError(null);
    try {
      const { data } = await api<Partial<Record<ShopStore, Bag>>>(`/api/v1/bag/${productId}`, { method: "PATCH", body: { qty } });
      const next = data[store];
      if (next) setOverride(next);
      notifyBagChanged(store, next);
    } catch (err) {
      setError(asFailure(err));
    } finally {
      setBusy(null);
    }
  }

  async function empty() {
    setBusy("all");
    setError(null);
    try {
      const { data } = await api<Bags>("/api/v1/bag", { method: "DELETE", query: { store } });
      const next = data[store];
      if (next) setOverride(next);
      else loaded.reload();
      notifyBagChanged(store, next);
    } catch (err) {
      setError(asFailure(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: base, label: "Keep shopping" }} kicker={bag?.store_name ?? (store === "shop" ? "Hatbazar Store" : "Hatbazar Bazar")} title="Your bag" />
      <ErrorNotice error={loaded.error ?? error} className="mb-4" />
      {loaded.loading && !bag ? (
        <Loading label="Reading your bag" />
      ) : !bag || bag.lines.length === 0 ? (
        <EmptyState title="Your bag is empty" action={<LinkButton href={base}>Browse the {store === "shop" ? "Store" : "Bazar"}</LinkButton>}>
          Add something, then come back to check out.
        </EmptyState>
      ) : (
        <div className="grid gap-4">
          {bag.seller && (
            <Notice tone="info">
              A Bazar bag holds one seller&apos;s items. This one is from <b>{bag.seller.name}</b>{bag.seller.city ? `, ${bag.seller.city}` : ""}.
            </Notice>
          )}
          <Panel flush>
            <ul>
              {bag.lines.map((l) => (
                <li key={l.product_id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 border-b border-line-soft px-5 py-4 last:border-b-0 sm:flex sm:items-center sm:gap-4">
                  <ProductSign bn={l.bn} seed={l.product_id} size="sm" />
                  <div className="min-w-0 sm:flex-1">
                    <Link href={`${base}/p/${l.product_id}`} className="font-semibold text-ink no-underline hover:underline">
                      {l.name}
                    </Link>
                    <p className="text-sm text-ink-3">
                      {tk(l.price)} / {l.unit}
                      {l.stock_note ? ` · ${l.stock_note}` : ""}
                    </p>
                    {l.problem && (
                      <p className="mt-1 text-[13px] font-medium text-chili" role="alert">
                        {l.problem}
                      </p>
                    )}
                  </div>
                  <div className="col-start-2 flex items-center justify-between gap-4 sm:contents">
                  <div className="flex items-center rounded-field border border-line" role="group" aria-label={`Quantity of ${l.name}`}>
                    <button type="button" className="flex size-10 items-center justify-center disabled:opacity-40" disabled={busy !== null} onClick={() => void setQty(l.product_id, l.qty - 1)} aria-label={l.qty === 1 ? `Remove ${l.name}` : "One less"}>
                      {l.qty === 1 ? <Trash2 aria-hidden size={16} strokeWidth={1.75} /> : <Minus aria-hidden size={16} strokeWidth={1.75} />}
                    </button>
                    <span className="stretch-semi w-8 text-center font-semibold">{l.qty}</span>
                    <button type="button" className="flex size-10 items-center justify-center disabled:opacity-40" disabled={busy !== null || l.qty >= 20} onClick={() => void setQty(l.product_id, l.qty + 1)} aria-label="One more">
                      <Plus aria-hidden size={16} strokeWidth={1.75} />
                    </button>
                  </div>
                  <span className="stretch-semi whitespace-nowrap text-right font-semibold sm:w-24">{tk(l.line_total)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-line px-5 py-4">
              <span className="text-ink-2">
                {bag.items} item{bag.items === 1 ? "" : "s"}
              </span>
              <span className="stretch-narrow text-3xl font-bold">{tk(bag.subtotal)}</span>
            </div>
          </Panel>
          <p className="text-sm text-ink-3">Delivery and any cash-on-delivery charge are added at checkout, priced by the server for your city.</p>
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`${base}/checkout`} aria-disabled={!bag.ready_for_checkout} className={bag.ready_for_checkout ? "" : "pointer-events-none opacity-55"}>
              Go to checkout
            </LinkButton>
            <Button variant="danger" onClick={() => void empty()} pending={busy === "all"} disabled={busy !== null}>
              Empty the bag
            </Button>
          </div>
          {!bag.ready_for_checkout && <p className="text-[13px] text-chili">Fix the lines marked in red first.</p>}
        </div>
      )}
    </div>
  );
}
