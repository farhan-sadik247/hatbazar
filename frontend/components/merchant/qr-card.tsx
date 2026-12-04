"use client";

// The shop's QR card. The server draws the QR (GET /api/v1/merchant/qr?format=svg); this
// screen never builds a QR itself. Inside it: only the shop code and the optional amount.

import { useState } from "react";
import { Printer } from "lucide-react";
import { withQuery } from "@/frontend/lib/api";
import { useApi } from "@/frontend/lib/hooks";
import { tk } from "@/frontend/lib/format";
import { Button } from "@/frontend/components/ui/button";
import { AmountField } from "@/frontend/components/ui/field";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type MerchantQr = { merchant_code: string; name: string; amount: number | null; note: string; payload: string };

export function QrCard() {
  const [draft, setDraft] = useState("");
  // The amount the card is drawn for; changes only when the shop presses the button.
  const [amount, setAmount] = useState<number | null>(null);
  const { data, error, loading } = useApi<MerchantQr>("/api/v1/merchant/qr", { amount });

  const fieldError = error?.fields.amount;
  // Empty or zero ("0", "00") means an open-amount QR, never a Tk 0 card.
  const draftAmount = Number(draft) > 0 ? Number(draft) : null;

  return (
    <div>
      <div className="print:hidden">
        <PageHeader
          kicker="HatPay QR · merchant desk"
          title="QR card"
          lead="Keep it at the counter or print it. Customers scan it and pay on their own phone."
          actions={
            <Button variant="quiet" size="sm" onClick={() => window.print()} icon={<Printer aria-hidden size={16} strokeWidth={1.75} />}>
              Print
            </Button>
          }
        />
        {/* A field error goes under the field; anything else at the top. */}
        <ErrorNotice error={error && !fieldError ? error : null} className="mb-4" />
      </div>

      <div className="grid items-start gap-6 md:grid-cols-[auto_1fr]">
        {/* Ink on white only: no colour frame, also in dark mode. */}
        <figure className="mx-auto w-[min(22rem,100%)] rounded-[18px] border-2 border-black bg-white p-6 text-center text-black print:border-black">
          {!data && loading && <Loading label="Drawing your QR" />}
          {data && (
            <>
              <figcaption className="text-xl font-bold">{data.name}</figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element -- the server's SVG, not a static asset */}
              <img
                src={withQuery("/api/v1/merchant/qr", { format: "svg", amount: data.amount })}
                alt={`QR code to pay ${data.name}, shop code ${data.merchant_code}`}
                className="mx-auto my-4 aspect-square w-full max-w-64"
              />
              <p className="stretch-semi text-2xl font-bold tracking-[0.03em]">{data.merchant_code}</p>
              {data.amount !== null && <p className="stretch-narrow mt-2 text-5xl font-bold">{tk(data.amount)}</p>}
              <p className="mt-3 text-sm">No fee to the customer</p>
            </>
          )}
        </figure>

        <div className="grid gap-4 print:hidden">
          <Panel title="Fixed amount (optional)">
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                setAmount(draftAmount);
              }}
            >
              <AmountField label="Amount" hint="Leave empty to let the customer type the amount." value={draft} onChange={setDraft} error={fieldError} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" pending={loading}>
                  {draftAmount ? `Make a ${tk(draftAmount)} QR` : "Make an open-amount QR"}
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => {
                    setDraft("");
                    setAmount(null);
                  }}
                >
                  Clear amount
                </Button>
              </div>
            </form>
          </Panel>

          <Panel title="What is inside the QR">
            <p className="text-ink-2">Only the shop code (and the amount), as a link to the pay page. Never a name or balance.</p>
            {data && <p className="stretch-semi mt-2 break-all rounded-lg bg-paper px-3 py-2 text-sm">{data.payload}</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
