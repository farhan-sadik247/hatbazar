"use client";

// My orders (GET /api/v1/orders), both shops, newest first.

import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/frontend/lib/hooks";
import { dateTime, tk } from "@/frontend/lib/format";
import type { Order, ShopStore } from "@/frontend/lib/shop-types";
import { Chip, EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { LinkButton } from "@/frontend/components/ui/button";
import { Badge, OrderStatusBadge } from "@/frontend/components/ui/badge";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

export function OrdersList() {
  const [store, setStore] = useState<ShopStore | null>(null);
  const { data, error, loading } = useApi<{ count: number; rows: Order[] }>("/api/v1/orders", { store });

  return (
    <div className="max-w-3xl">
      <PageHeader kicker="Store and Bazar" title="My orders" />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Shop">
        <Chip on={store === null} onClick={() => setStore(null)}>
          Both
        </Chip>
        <Chip on={store === "shop"} onClick={() => setStore("shop")}>
          Store
        </Chip>
        <Chip on={store === "market"} onClick={() => setStore("market")}>
          Bazar
        </Chip>
      </div>
      <ErrorNotice error={error} className="mb-4" />
      {loading && !data ? (
        <Loading label="Reading your orders" />
      ) : data && data.rows.length ? (
        <Panel flush>
          <ul>
            {data.rows.map((o) => (
              <li key={o.order_id} className="border-b border-line-soft last:border-b-0">
                <Link href={`/orders/${o.order_id}`} className="flex flex-wrap items-center gap-3 px-5 py-4 text-ink no-underline hover:bg-paper">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      Order {o.order_id} <span className="font-normal text-ink-3">· {o.store_name}</span>
                    </p>
                    <p className="text-[13px] text-ink-3">
                      {dateTime(o.placed_at)} · {o.method === "mfs" ? "Test MFS" : "Cash on delivery"} · {o.city}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {o.method === "cod" && <Badge tone="plain">COD</Badge>}
                    <OrderStatusBadge status={o.status} />
                    <span className="stretch-semi w-24 text-right font-semibold">{tk(o.total)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : (
        <EmptyState
          title="No orders yet"
          action={
            <div className="flex gap-2">
              <LinkButton href="/store">Browse the Store</LinkButton>
              <LinkButton href="/bazar" variant="quiet">
                Browse the Bazar
              </LinkButton>
            </div>
          }
        >
          Your orders appear here after checkout.
        </EmptyState>
      )}
    </div>
  );
}
