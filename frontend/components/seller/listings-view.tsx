"use client";

// The seller's listings (GET /api/v1/seller/listings), including taken-down ones. Add a listing
// (POST, on sale straight away), edit fields (PATCH sends only what changed), change stock by a
// number (add_stock; stock is never set directly), take down (DELETE) or put back (active: true).

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { tk } from "@/frontend/lib/format";
import { ProductSign } from "@/frontend/components/ui/product-sign";
import { EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { Badge } from "@/frontend/components/ui/badge";
import { AmountField, Field, TextArea } from "@/frontend/components/ui/field";
import { ConfirmDialog } from "@/frontend/components/ui/confirm";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type Listing = { id: number; name: string; bn: string; blurb: string; category: string; price: number; unit: string; stock: number; active: boolean; on_sale: boolean; stock_note: string | null; created_at: string };
type Draft = { name: string; bn: string; blurb: string; category: string; price: string; unit: string; stock: string };

const EMPTY: Draft = { name: "", bn: "", blurb: "", category: "", price: "", unit: "each", stock: "1" };

export function ListingsView() {
  const startAdding = useSearchParams().get("add") === "1";
  const { data, error, loading, reload } = useApi<{ count: number; rows: Listing[] }>("/api/v1/seller/listings");
  const [editing, setEditing] = useState<number | "new" | null>(startAdding ? "new" : null);
  const [notice, setNotice] = useState<string | null>(null);

  function done(message: string) {
    setEditing(null);
    setNotice(message);
    reload();
  }

  const rows = data?.rows ?? [];
  const current = typeof editing === "number" ? rows.find((r) => r.id === editing) : undefined;

  return (
    <div className="max-w-4xl">
      <PageHeader
        kicker="Bazar seller"
        title="Listings"
        lead="Everything you sell in the Bazar. A new listing is on sale straight away."
        actions={
          editing === null ? (
            <Button onClick={() => { setNotice(null); setEditing("new"); }} icon={<Plus aria-hidden size={18} strokeWidth={1.75} />}>
              Add a listing
            </Button>
          ) : undefined
        }
      />
      {data && (
        <dl className="mb-5 grid grid-cols-3 gap-3">
          <Summary label="Total listings" value={rows.length} />
          <Summary label="On sale" value={rows.filter((r) => r.on_sale).length} />
          <Summary label="Out of stock" value={rows.filter((r) => r.stock <= 0).length} />
        </dl>
      )}
      <ErrorNotice error={error} className="mb-4" />
      {notice && (
        <Notice tone="ok" className="mb-4">
          {notice}
        </Notice>
      )}

      {editing === "new" && <ListingForm onCancel={() => setEditing(null)} onDone={done} />}
      {current && <ListingForm key={current.id} listing={current} onCancel={() => setEditing(null)} onDone={done} />}

      {loading && !data ? (
        <Loading label="Reading your listings" />
      ) : rows.length ? (
        <ul className="mt-4 grid gap-3">
          {rows.map((l) => (
            <ListingRow key={l.id} listing={l} onEdit={() => { setNotice(null); setEditing(l.id); }} onDone={done} />
          ))}
        </ul>
      ) : editing !== "new" ? (
        <EmptyState title="No listings yet" action={<Button onClick={() => setEditing("new")}>Add a listing</Button>}>
          Add your first item: a name, a Bangla word for the tile, a price and how many you have.
        </EmptyState>
      ) : null}
    </div>
  );
}

function ListingRow({ listing: l, onEdit, onDone }: { listing: Listing; onEdit: () => void; onDone: (m: string) => void }) {
  const [stockBy, setStockBy] = useState("");
  const [busy, setBusy] = useState<"stock" | "down" | "up" | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [askDown, setAskDown] = useState(false);

  async function run(kind: "stock" | "down" | "up") {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "down") {
        await api(`/api/v1/seller/listings/${l.id}`, { method: "DELETE" });
        onDone(`${l.name} is taken down. It stays on old orders; put it back any time.`);
      } else {
        const body = kind === "up" ? { active: true } : { add_stock: Number(stockBy) };
        const { data } = await api<Listing & { changed: string[] }>(`/api/v1/seller/listings/${l.id}`, { method: "PATCH", body });
        setStockBy("");
        onDone(`${data.name}: ${data.changed.join(", ") || "no change"}.`);
      }
    } catch (err) {
      setError(asFailure(err));
    } finally {
      setBusy(null);
      setAskDown(false);
    }
  }

  const stockNumber = /^-?\d+$/.test(stockBy) && Number(stockBy) !== 0;

  return (
    <li className={`rounded-[18px] border border-line bg-surface p-4 ${l.on_sale ? "" : "opacity-75"}`}>
      <div className="flex flex-wrap items-start gap-4">
        <ProductSign bn={l.bn} seed={l.id} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            {l.on_sale ? (
              <Link href={`/bazar/p/${l.id}`} className="font-semibold text-ink no-underline hover:underline">
                {l.name}
              </Link>
            ) : (
              <span className="font-semibold">{l.name}</span>
            )}
            {l.on_sale ? <Badge tone="ok">On sale</Badge> : <Badge tone="plain">Taken down</Badge>}
            {l.stock_note && <Badge tone={l.stock === 0 ? "no" : "hold"}>{l.stock_note}</Badge>}
          </p>
          <p className="text-sm text-ink-2">
            {tk(l.price)} / {l.unit} · {l.category} · Stock <b className="text-ink">{l.stock}</b>
          </p>
          {l.blurb && <p className="mt-0.5 text-[13px] text-ink-3">{l.blurb}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="quiet" size="sm" onClick={onEdit}>
            Edit
          </Button>
          {l.on_sale ? (
            <Button variant="danger" size="sm" onClick={() => setAskDown(true)}>
              Take down
            </Button>
          ) : (
            <Button size="sm" pending={busy === "up"} onClick={() => void run("up")}>
              Put back on sale
            </Button>
          )}
        </div>
      </div>
      <form
        className="mt-3 flex flex-wrap items-end gap-2 border-t border-line-soft pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (stockNumber) void run("stock");
        }}
      >
        <Field
          className="w-44"
          label="Change stock by"
          hint="e.g. 5, or -2 to remove"
          inputMode="numeric"
          value={stockBy}
          onChange={(e) => setStockBy(e.target.value.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "").slice(0, 6))}
          error={error?.fields.add_stock}
        />
        <Button type="submit" size="sm" variant="quiet" pending={busy === "stock"} disabled={!stockNumber} className="mb-[26px]">
          {stockNumber ? (Number(stockBy) > 0 ? `Add ${Number(stockBy)}` : `Remove ${-Number(stockBy)}`) : "Update stock"}
        </Button>
      </form>
      <ErrorNotice error={error && !error.fields.add_stock ? error : null} className="mt-2" />
      <ConfirmDialog open={askDown} title={`Take down ${l.name}?`} confirmLabel="Take it down" danger pending={busy === "down"} onConfirm={() => void run("down")} onCancel={() => setAskDown(false)}>
        It disappears from the Bazar and bags can no longer check it out. Orders already placed are kept. You can put it back later.
      </ConfirmDialog>
    </li>
  );
}

function ListingForm({ listing, onCancel, onDone }: { listing?: Listing; onCancel: () => void; onDone: (m: string) => void }) {
  const [d, setD] = useState<Draft>(
    listing ? { name: listing.name, bn: listing.bn, blurb: listing.blurb, category: listing.category, price: String(listing.price), unit: listing.unit, stock: String(listing.stock) } : EMPTY,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const set = (k: keyof Draft) => (v: string) => setD((x) => ({ ...x, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const fields = { name: d.name.trim(), bn: d.bn.trim(), blurb: d.blurb.trim(), category: d.category.trim(), price: Number(d.price), unit: d.unit.trim() };
    try {
      if (!listing) {
        const { data } = await api<Listing>("/api/v1/seller/listings", { body: { ...fields, stock: Number(d.stock) } });
        onDone(`${data.name} is on sale in the Bazar.`);
      } else {
        // Send only what changed; stock changes through "Change stock by" on the row.
        const changed = Object.fromEntries(Object.entries(fields).filter(([k, v]) => listing[k as keyof Listing] !== v));
        if (Object.keys(changed).length === 0) {
          onCancel();
          return;
        }
        const { data } = await api<Listing & { changed: string[] }>(`/api/v1/seller/listings/${listing.id}`, { method: "PATCH", body: changed });
        onDone(`${data.name}: ${data.changed.join(", ")}.`);
      }
    } catch (err) {
      setError(asFailure(err));
      setPending(false);
    }
  }

  const f = error?.fields ?? {};
  return (
    <Panel title={listing ? `Edit ${listing.name}` : "Add a listing"} className="mb-2">
      <form onSubmit={save} noValidate className="grid gap-4">
        <ErrorNotice error={error} />
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <Field label="Item name" hint="3 to 80 characters" value={d.name} onChange={(e) => set("name")(e.target.value.slice(0, 80))} error={f.name} />
          <Field label="Bangla word for the tile" hint="e.g. শাড়ি" lang="bn" value={d.bn} onChange={(e) => set("bn")(e.target.value.slice(0, 20))} error={f.bn} />
        </div>
        <TextArea label="Short description (optional)" hint="Up to 200 characters" value={d.blurb} onChange={(e) => set("blurb")(e.target.value.slice(0, 200))} error={f.blurb} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Category" hint="Letters only, e.g. Textiles" value={d.category} onChange={(e) => set("category")(e.target.value.slice(0, 30))} error={f.category} />
          <AmountField label="Price" hint="Whole taka" value={d.price} onChange={set("price")} error={f.price} />
          <Field label="Unit" hint="e.g. each, 5 kg" value={d.unit} onChange={(e) => set("unit")(e.target.value.slice(0, 20))} error={f.unit} />
        </div>
        {!listing && <Field className="max-w-44" label="How many you have" inputMode="numeric" value={d.stock} onChange={(e) => set("stock")(e.target.value.replace(/\D/g, "").slice(0, 5))} error={f.stock} />}
        {listing && <p className="text-[13px] text-ink-3">A new price applies to new checkouts; orders already placed keep their price.</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" pending={pending}>
            {listing ? "Save changes" : "Put it on sale"}
          </Button>
          <Button variant="quiet" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-field border border-line bg-surface px-4 py-3">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd className="stretch-narrow text-3xl font-bold text-neel">{value}</dd>
    </div>
  );
}
