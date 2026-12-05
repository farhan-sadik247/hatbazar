"use client";

// S2: checkout. The server prices the bag for the chosen method and city
// (GET /api/v1/checkout): delivery, any cash-on-delivery charge and the total. Placing the order
// (POST /api/v1/orders) reserves the stock and empties the bag; MFS then goes to Test MFS,
// HatPay to the confirm and PIN screens (/orders/:id/hatpay), COD to the order.

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Smartphone, Wallet } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { useMe } from "@/frontend/lib/session";
import { tk } from "@/frontend/lib/format";
import { CITIES } from "@/frontend/lib/constants";
import { notifyBagChanged } from "@/frontend/lib/bag";
import { STORE_PATH, type Checkout, type PayMethod, type PlaceResult, type ShopStore } from "@/frontend/lib/shop-types";
import { FeeBox, type FeeLine } from "@/frontend/components/ui/fee-box";
import { SelectField, TextArea } from "@/frontend/components/ui/field";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { cn } from "@/frontend/lib/cn";

export function CheckoutForm({ store }: { store: ShopStore }) {
  const me = useMe();
  const router = useRouter();
  const base = STORE_PATH[store];
  const [method, setMethod] = useState<PayMethod>("mfs");
  const [city, setCity] = useState(me.city);
  const [address, setAddress] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const preview = useApi<Checkout>("/api/v1/checkout", { store, method, city });
  const c = preview.data;

  async function place(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { data, status } = await api<PlaceResult>("/api/v1/orders", { body: { store, method, city, address: address.trim() } });
      // The bag is empty now; if the buyer comes back to checkout it must not look busy.
      setPending(false);
      preview.reload();
      notifyBagChanged(store);
      if (data.payment) router.push(`/mock-pay/${data.payment.payment_id}?order=${data.order.order_id}`);
      else if (data.hatpay) router.push(`/orders/${data.order.order_id}/hatpay`);
      else router.push(`/orders/${data.order.order_id}?placed=${status === 202 || data.order.status === "held" ? "held" : "1"}`);
    } catch (err) {
      setError(asFailure(err));
      setPending(false);
      preview.reload();
    }
  }

  if (preview.loading && !c) return <Loading label="Pricing your bag" />;
  if (c && c.lines.length === 0) {
    return (
      <div className="max-w-xl">
        <PageHeader back={{ href: base, label: "Keep shopping" }} title="Checkout" />
        <EmptyState title="Your bag is empty" action={<LinkButton href={base}>Browse the {store === "shop" ? "Store" : "Bazar"}</LinkButton>}>
          Add something first.
        </EmptyState>
      </div>
    );
  }

  const lines: FeeLine[] = c
    ? [
        { label: `Items (${c.lines.reduce((n, l) => n + l.qty, 0)})`, amount: c.subtotal },
        { label: `Delivery to ${c.city}`, amount: c.delivery },
        ...(c.method === "cod" ? [{ label: "Cash-on-delivery charge", amount: c.cod_fee }] : []),
      ]
    : [];

  return (
    <div>
      <PageHeader back={{ href: `${base}/bag`, label: "Back to the bag" }} kicker={c?.store_name} title="Checkout" lead={c?.seller ? `From ${c.seller.name}.` : undefined} />
      <ErrorNotice error={preview.error} className="mb-4" />
      <form onSubmit={place} noValidate className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="grid gap-5">
          <fieldset>
            <legend className="mb-2 text-[15px] font-semibold">How to pay</legend>
            <div className="grid gap-3">
              <MethodChoice
                on={method === "hatpay"}
                onPick={() => setMethod("hatpay")}
                icon={<Wallet size={20} strokeWidth={1.75} />}
                title="Pay from my HatPay wallet"
                note={store === "market" ? "From your own balance, confirmed with your PIN. No fee. Held in escrow until you confirm delivery." : "From your own balance, confirmed with your PIN. No fee."}
              />
              <MethodChoice on={method === "mfs"} onPick={() => setMethod("mfs")} icon={<Smartphone size={20} strokeWidth={1.75} />} title="Pay now on Test MFS" note={store === "market" ? "A stand-in for an outside mobile wallet, not your HatPay balance. Held in escrow until you confirm delivery." : "A stand-in for an outside mobile wallet, not your HatPay balance. Paid only after the server checks it."} />
              <MethodChoice on={method === "cod"} onPick={() => setMethod("cod")} icon={<Banknote size={20} strokeWidth={1.75} />} title="Cash on delivery" note="Pay the courier. A small charge applies." />
            </div>
          </fieldset>
          <SelectField label="Deliver to city" value={city} onChange={(e) => setCity(e.target.value)} options={CITIES.map((x) => ({ value: x, label: x }))} error={error?.fields.city} />
          <TextArea label="Delivery address" hint="10 to 200 characters: house, road, area" value={address} onChange={(e) => setAddress(e.target.value.slice(0, 200))} error={error?.fields.address} maxLength={200} />
          <ErrorNotice error={error && !error.fields.address && !error.fields.city ? error : null} />
        </div>

        <div className="grid gap-4">
          <Panel title="Your order">
            <ul className="grid gap-1.5 text-sm">
              {c?.lines.map((l) => (
                <li key={l.product_id} className="flex items-start justify-between gap-3">
                  <span className="min-w-0 wrap-break-word">
                    {l.name} <span className="whitespace-nowrap text-ink-3">× {l.qty}</span>
                  </span>
                  <span className="stretch-semi shrink-0 whitespace-nowrap font-semibold">{tk(l.line_total)}</span>
                </li>
              ))}
            </ul>
          </Panel>
          {c && (
            <FeeBox
              lines={lines}
              total={c.total}
              footer={
                c.method === "hatpay" && c.wallet ? (
                  <span className="grid gap-1">
                    <span className="flex flex-wrap justify-between gap-2">
                      <span>HatPay balance {tk(c.wallet.balance)}</span>
                      <span className={cn("font-semibold", c.wallet.enough_balance ? "text-ink" : "text-chili")}>After {tk(c.wallet.balance_after)}</span>
                    </span>
                    <span>You confirm with your HatPay PIN next.</span>
                  </span>
                ) : method === "mfs" ? (
                  "You pay this on Test MFS next."
                ) : (
                  "You pay this to the courier."
                )
              }
              className={cn(preview.loading && "opacity-60")}
            />
          )}
          {c && c.problems.length > 0 && (
            <Notice tone="error" title="Fix these first">
              <ul className="list-disc pl-4">
                {c.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Notice>
          )}
          <Button type="submit" pending={pending} disabled={!c?.can_place || preview.loading || address.trim().length < 10}>
            {c
              ? method === "mfs"
                ? `Place order and pay ${tk(c.total)}`
                : method === "hatpay"
                  ? `Place order, pay ${tk(c.total)} from HatPay`
                  : `Place order, pay ${tk(c.total)} on delivery`
              : "Place order"}
          </Button>
          {address.trim().length > 0 && address.trim().length < 10 && <p className="text-[13px] text-ink-3">The address needs at least 10 characters.</p>}
        </div>
      </form>
    </div>
  );
}

function MethodChoice({ on, onPick, icon, title, note }: { on: boolean; onPick: () => void; icon: React.ReactNode; title: string; note: string }) {
  return (
    <label className={cn("flex cursor-pointer gap-3 rounded-field border-[1.5px] bg-surface p-4", on ? "border-neel bg-neel-wash" : "border-line")}>
      <input type="radio" name="method" checked={on} onChange={onPick} className="sr-only" />
      <span aria-hidden className={cn("mt-0.5 shrink-0", on ? "text-neel" : "text-ink-3")}>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-[13px] text-ink-2">{note}</span>
      </span>
    </label>
  );
}
