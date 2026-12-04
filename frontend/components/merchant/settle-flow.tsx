"use client";

// Q4 Settle now: amount and fee → PIN → result (/txn/<id>?result=1). The fee and the net are
// the server's (GET /api/v1/merchant/settle); the PIN screen is a separate screen (AGENTS.md rule 9).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiFailure } from "@/frontend/lib/api";
import { useAction, useApi, type Loadable } from "@/frontend/lib/hooks";
import { tk } from "@/frontend/lib/format";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { FeeBox } from "@/frontend/components/ui/fee-box";
import { PinField } from "@/frontend/components/ui/field";
import { EmptyState, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { Steps } from "@/frontend/components/ui/steps";
import { ConfirmDialog } from "@/frontend/components/ui/confirm";

type Preview =
  | { merchant_code: string; can_settle: true; amount: number; fee: number; net: number; settled: number }
  | { merchant_code: string; can_settle: false; message: string; settled: number };

type Quote = Extract<Preview, { can_settle: true }>;
type Settled = { status: string; txn_id: string };

const LABELS = ["Amount and fee", "PIN", "Result"];

export function SettleFlow() {
  const router = useRouter();
  const preview = useApi<Preview>("/api/v1/merchant/settle");
  // The step-1 answer the shop agreed to; set only while on the PIN screen.
  const [quote, setQuote] = useState<Quote | null>(null);
  const [pin, setPin] = useState("");
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const settle = useAction(async (body: { amount: number; pin: string }): Promise<Settled | { restart: string }> => {
    try {
      return (await api<Settled>("/api/v1/merchant/settle", { body })).data;
    } catch (err) {
      // The amount on screen is no longer true: start again from step 1, not an error on the PIN screen.
      if (err instanceof ApiFailure && (err.code === "settle_changed" || err.code === "nothing_to_settle")) return { restart: err.code };
      throw err;
    }
  });

  function backToStepOne(message: string | null) {
    setQuote(null);
    setPin("");
    setAsking(false);
    setNotice(message);
    settle.setError(null);
    preview.reload();
  }

  async function confirm() {
    if (!quote) return;
    const sent = pin;
    setPin(""); // cleared after every try, never kept
    const res = await settle.run({ amount: quote.amount, pin: sent });
    setAsking(false);
    if (!res) return; // wrong PIN, too many tries, network: the error shows on the PIN screen
    if ("restart" in res) {
      backToStepOne(res.restart === "settle_changed" ? "The amount changed. Here is the amount now; check it and settle again." : null);
      return;
    }
    // Reset first: Next keeps page state on Back, which must never show the old PIN screen.
    backToStepOne(null);
    router.push(`/txn/${res.txn_id}?result=1`);
  }

  const err = settle.error;

  return (
    <div className="max-w-xl">
      <PageHeader kicker="HatPay QR · merchant desk" title="Settle now" lead="Move today's takings to your settled balance. Every evening at 21:30 this happens automatically." />
      <Steps current={quote ? 1 : 0} labels={LABELS} />

      {quote ? (
        <PinStep quote={quote} pin={pin} setPin={setPin} pending={settle.pending} error={err} onAsk={() => setAsking(true)} onBack={() => backToStepOne(null)} />
      ) : (
        <AmountStep preview={preview} notice={notice} onNext={(q) => {
          setNotice(null);
          settle.setError(null);
          setQuote(q);
        }} />
      )}

      {quote && (
        <ConfirmDialog
          open={asking}
          title={`Settle ${tk(quote.amount)} now?`}
          confirmLabel={`Settle ${tk(quote.amount)} now`}
          pending={settle.pending}
          onConfirm={confirm}
          onCancel={() => setAsking(false)}
        >
          This can&apos;t be undone. Fee {tk(quote.fee)}, {tk(quote.net)} to your settled balance.
        </ConfirmDialog>
      )}
    </div>
  );
}

function AmountStep({ preview, notice, onNext }: { preview: Loadable<Preview>; notice: string | null; onNext: (q: Quote) => void }) {
  const { data, error, loading } = preview;
  if (!data && loading) return <Loading label="Reading your unsettled takings" />;
  return (
    <div className="grid gap-4">
      {notice && <Notice tone="info">{notice}</Notice>}
      <ErrorNotice error={error} />
      {data && !data.can_settle && (
        <EmptyState title="No unsettled takings" action={<LinkButton href="/merchant/qr" variant="quiet">Show your QR card</LinkButton>}>
          Settled balance {tk(data.settled)}.
        </EmptyState>
      )}
      {data?.can_settle && (
        <>
          <FeeBox
            lines={[
              { label: "Unsettled takings", amount: data.amount },
              { label: "Settlement fee (1%)", amount: data.fee, fee: true },
            ]}
            total={data.net}
            totalLabel="To your settled balance"
            footer="One balanced posting: takings debited, settled balance and fee income credited."
          />
          <p className="text-sm text-ink-2">Settled balance now: {tk(data.settled)}</p>
          <Button onClick={() => onNext(data)} disabled={loading}>
            Settle {tk(data.amount)} now
          </Button>
        </>
      )}
    </div>
  );
}

function PinStep({ quote, pin, setPin, pending, error, onAsk, onBack }: { quote: Quote; pin: string; setPin: (p: string) => void; pending: boolean; error: ApiFailure | null; onAsk: () => void; onBack: () => void }) {
  const tooMany = error?.status === 429;
  return (
    <Panel>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (pin) onAsk();
        }}
      >
        <p className="text-lg">
          Settle {tk(quote.amount)}: fee {tk(quote.fee)}, {tk(quote.net)} to your settled balance.
        </p>
        {/* A PIN error goes under the field only; anything else at the top. */}
        {tooMany ? <Notice tone="error">Too many wrong PINs, wait 15 minutes.</Notice> : <ErrorNotice error={error?.fields.pin ? null : error} />}
        <PinField label="Your PIN" value={pin} onChange={setPin} autoFocus error={error?.fields.pin} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" pending={pending} disabled={!pin || tooMany}>
            Settle {tk(quote.amount)} now
          </Button>
          <Button variant="quiet" onClick={onBack} disabled={pending}>
            Back to amount
          </Button>
        </div>
      </form>
    </Panel>
  );
}
