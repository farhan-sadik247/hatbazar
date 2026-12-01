"use client";

// The shop's "show this to pay" card (GET /api/v1/merchant/qr). Ink on white only: no live
// provider's frame or colours (group-2 PRODUCT.md). The image is the API's own SVG, loaded as an
// <img> so no server markup is injected into the page. Scanning it cannot take money: the
// customer still sees the fee and enters their PIN.

import { useState, type FormEvent } from "react";
import { Printer } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { tk } from "@/frontend/lib/format";
import { withQuery } from "@/frontend/lib/api";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { AmountField } from "@/frontend/components/ui/field";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";

type Qr = { merchant_code: string; name: string; amount: number | null; note: string; payload: string };

export function QrCardView() {
  const [draft, setDraft] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const { data, error, loading } = useApi<Qr>("/api/v1/merchant/qr", { amount });

  function apply(e: FormEvent) {
    e.preventDefault();
    setAmount(draft ? Number(draft) : null);
  }

  return (
    <div>
      <div className="print:hidden">
        <PageHeader kicker="HatPay QR" title="Show this to pay" lead="Customers scan it with HatPay, check the shop name and amount, and confirm with their PIN. No fee for them." />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="print:m-0">
          <div className="theme-light rounded-card border-2 border-ink bg-white p-6 text-center text-ink">
            <p lang="bn" className="stretch-narrow text-2xl font-bold">
              হাটবাজার
            </p>
            <p className="text-sm font-semibold">Pay with HatPay</p>
            <div className="mx-auto mt-4 aspect-square w-full max-w-64">
              {data ? (
                // eslint-disable-next-line @next/next/no-img-element -- a same-origin SVG from the API, not a static asset
                <img
                  src={withQuery("/api/v1/merchant/qr", { format: "svg", amount })}
                  alt={`QR code to pay ${data.name}${data.amount ? ` ${tk(data.amount)}` : ""}, shop code ${data.merchant_code}`}
                  className="size-full"
                />
              ) : (
                <Skeleton className="size-full" />
              )}
            </div>
            <p className="mt-4 text-xl font-bold">{data?.name ?? " "}</p>
            <p className="stretch-semi text-lg font-semibold tracking-[0.04em]">{data?.merchant_code ?? " "}</p>
            {data?.amount ? <p className="stretch-narrow mt-2 text-4xl font-bold">{tk(data.amount)}</p> : null}
            <p className="mt-2 text-sm">{data?.note ?? "No fee to the customer."}</p>
            <p className="mt-3 text-[11px] text-ink-3">Test money only</p>
          </div>
        </div>

        <div className="grid gap-4 print:hidden">
          <ErrorNotice error={error} />
          <Panel title="Fixed amount (optional)">
            <form onSubmit={apply} className="grid gap-3">
              <AmountField label="Amount on the QR" hint="Leave empty so the customer types the amount" value={draft} onChange={setDraft} error={error?.fields.amount} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" pending={loading}>
                  {draft ? `Make a ${tk(Number(draft))} QR` : "Make an open-amount QR"}
                </Button>
                {amount !== null && (
                  <Button
                    variant="quiet"
                    onClick={() => {
                      setDraft("");
                      setAmount(null);
                    }}
                  >
                    Clear amount
                  </Button>
                )}
              </div>
            </form>
          </Panel>
          <Panel title="What the QR holds">
            <p className="text-sm text-ink-2">Only the shop code{amount ? " and the amount" : ""}, as a link to the pay page. Never a name or balance.</p>
            {data && <p className="mt-2 break-all rounded-lg bg-paper px-3 py-2 font-mono text-[13px] text-ink-2">{data.payload}</p>}
          </Panel>
          <div>
            <Button variant="quiet" onClick={() => window.print()} icon={<Printer aria-hidden size={18} strokeWidth={1.75} />}>
              Print the card
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
