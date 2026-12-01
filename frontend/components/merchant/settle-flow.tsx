"use client";

// Q4: Settle now. Step 1 GET /api/v1/merchant/settle shows the whole unsettled amount, the 1% fee
// and what reaches the settled balance; step 2 POST settles exactly that amount with the PIN.
// If less is unsettled by then (409 settle_changed), the new preview is shown and asked again.

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { tk } from "@/frontend/lib/format";
import { FeeBox } from "@/frontend/components/ui/fee-box";
import { Steps } from "@/frontend/components/ui/steps";
import { PinField } from "@/frontend/components/ui/field";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { ConfirmDialog } from "@/frontend/components/ui/confirm";
import { EmptyState, PageHeader } from "@/frontend/components/ui/layout";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type Preview =
  | { merchant_code: string; can_settle: false; message: string; settled: number }
  | { merchant_code: string; can_settle: true; amount: number; fee: number; net: number; settled: number };

type Settled = { status: string; txn_id: string; amount: number; fee: number; net: number };

export function SettleFlow() {
  const router = useRouter();
  const preview = useApi<Preview>("/api/v1/merchant/settle");
  const [step, setStep] = useState<"preview" | "pin">("preview");
  const [pin, setPin] = useState("");
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const p = preview.data;

  async function settle() {
    if (!p || !p.can_settle) return;
    setPending(true);
    setError(null);
    try {
      const { data } = await api<Settled>("/api/v1/merchant/settle", { body: { amount: p.amount, pin } });
      // The page keeps its state if the shop comes back: leave it at a fresh preview.
      setStep("preview");
      setPin("");
      setAsking(false);
      setPending(false);
      preview.reload();
      router.push(`/txn/${data.txn_id}?result=1`);
    } catch (err) {
      const f = asFailure(err);
      setPin("");
      setAsking(false);
      setPending(false);
      if (f.code === "settle_changed" || f.code === "nothing_to_settle") {
        setStep("preview");
        setInfo(`${f.message} Here is the amount now; check it and settle again.`);
        preview.reload();
        return;
      }
      setError(f);
    }
  }

  function onPin(e: FormEvent) {
    e.preventDefault();
    setAsking(true);
  }

  return (
    <div className="max-w-xl">
      <PageHeader back={{ href: "/merchant", label: "Today" }} kicker="HatPay QR · Settlement" title="Settle now" lead={step === "preview" ? "Moves all unsettled takings to the settled balance. The fee is shown before you confirm." : undefined} />
      <Steps current={step === "preview" ? 1 : 2} labels={["Takings", "Fee and net", "PIN", "Result"]} />

      {info && (
        <Notice tone="info" className="mb-4">
          {info}
        </Notice>
      )}
      <ErrorNotice error={preview.error} className="mb-4" />

      {preview.loading && !p ? (
        <Loading label="Reading unsettled takings" />
      ) : p && !p.can_settle ? (
        <EmptyState title={p.message} action={<LinkButton href="/merchant">Back to today</LinkButton>}>
          Settled balance: {tk(p.settled)}. New payments appear as unsettled takings.
        </EmptyState>
      ) : p && p.can_settle && step === "preview" ? (
        <div className="grid gap-4">
          <h2 className="text-3xl font-bold">Check before you settle</h2>
          <FeeBox
            lines={[
              { label: "Unsettled takings", amount: p.amount },
              { label: "Settlement fee", amount: p.fee, fee: true },
            ]}
            total={p.net}
            totalLabel="Reaches your settled balance"
            footer={`Settled balance now ${tk(p.settled)}. Shop ${p.merchant_code}.`}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setStep("pin")}>Confirm with PIN</Button>
            <LinkButton href="/merchant" variant="quiet">
              Not now
            </LinkButton>
          </div>
        </div>
      ) : p && p.can_settle ? (
        <form onSubmit={onPin} noValidate className="grid gap-4">
          <ErrorNotice error={error?.code === "wrong_pin" ? null : error} />
          <p className="text-ink-2">
            Settle <b className="text-ink">{tk(p.amount)}</b>: fee {tk(p.fee)}, <b className="text-ink">{tk(p.net)}</b> to your settled balance.
          </p>
          <PinField
            // The PIN step is its own screen; focus goes straight to its only field.
            autoFocus
            label="Your PIN"
            value={pin}
            onChange={setPin}
            error={error?.code === "wrong_pin" ? error.message : error?.fields.pin}
            autoComplete="current-password"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pin.length < 4}>
              Settle {tk(p.amount)} now
            </Button>
            <Button variant="quiet" onClick={() => setStep("preview")}>
              Back to the fee
            </Button>
          </div>
          <ConfirmDialog
            open={asking}
            title={`Settle ${tk(p.amount)} now?`}
            confirmLabel={`Settle ${tk(p.amount)} now`}
            pending={pending}
            onConfirm={() => void settle()}
            onCancel={() => setAsking(false)}
          >
            {tk(p.net)} reaches your settled balance and {tk(p.fee)} goes to the fee. A settlement cannot be undone.
          </ConfirmDialog>
        </form>
      ) : null}
    </div>
  );
}
