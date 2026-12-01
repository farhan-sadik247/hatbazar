"use client";

// One flow for every wallet payment (DESIGN.md W4–W6, Q1–Q2, cash-out, agent cash-in):
//   1 Details → 2 Fee and total (the server's quote) → 3 PIN → 4 Result (/txn/:id?result=1)
// Confirm and PIN are separate screens (AGENTS.md rule 9). Every number shown comes from
// POST /api/v1/payments/quote; nothing is computed here.

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Clock, ScanLine } from "lucide-react";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { tk, walletId as fmtWallet } from "@/frontend/lib/format";
import { Button } from "@/frontend/components/ui/button";
import { AmountField, Field, PinField } from "@/frontend/components/ui/field";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { FeeBox } from "@/frontend/components/ui/fee-box";
import { Steps } from "@/frontend/components/ui/steps";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { QrScanner } from "./qr-scanner";

export type PaymentType = "send" | "cash_out" | "merchant_pay" | "cash_in";

export type Quote = {
  quote_id: string;
  type: PaymentType;
  to: { wallet_id: string; name: string };
  amount: number;
  fee: number;
  fee_rule: string;
  total: number;
  balance_before: number;
  balance_after: number;
  enough_balance: boolean;
  expires_in: number;
};

type ConfirmAnswer = { txn_id: string; status: "success" | "held" | "failed"; rule?: string; reason?: string };

const COPY: Record<
  PaymentType,
  { title: string; kicker: string; lead: string; toLabel: string; toHint: string; toPlaceholder: string; codeInput: boolean; action: (q: Quote) => string; balanceWord: string }
> = {
  send: {
    title: "Send money",
    kicker: "HatPay · Send",
    lead: "To any HatPay wallet. Tk 5 fee, shown before you confirm.",
    toLabel: "Receiver's wallet id",
    toHint: "11 digits, starts with 01",
    toPlaceholder: "01711000002",
    codeInput: false,
    action: (q) => `Send ${tk(q.total)}`,
    balanceWord: "Balance",
  },
  cash_out: {
    title: "Cash-out",
    kicker: "HatPay · Cash-out",
    lead: "Take cash at a Hatbazar Point agent. Fee 1%, minimum Tk 10.",
    toLabel: "Agent code",
    toHint: "Shown at the agent's counter, e.g. A-01811000001",
    toPlaceholder: "A-01811000001",
    codeInput: true,
    action: (q) => `Cash out ${tk(q.amount)}`,
    balanceWord: "Balance",
  },
  merchant_pay: {
    title: "Pay a shop",
    kicker: "HatPay · Pay a shop",
    lead: "Scan the shop's QR or type its code. No fee for you.",
    toLabel: "Shop code",
    toHint: "On the shop's QR card, e.g. M-01911000001",
    toPlaceholder: "M-01911000001",
    codeInput: true,
    action: (q) => `Pay ${tk(q.total)}`,
    balanceWord: "Balance",
  },
  cash_in: {
    title: "Cash-in",
    kicker: "Agent desk · Cash-in",
    lead: "Take the customer's cash, then put the same amount in their wallet from your float. Free for the customer.",
    toLabel: "Customer's wallet id",
    toHint: "11 digits, starts with 01",
    toPlaceholder: "01711000001",
    codeInput: false,
    action: (q) => `Cash in ${tk(q.amount)}`,
    balanceWord: "Float",
  },
};

const STEP_LABELS = ["Details", "Fee and total", "PIN", "Result"];

export function PaymentFlow({ type, initialTo = "", initialAmount = "", back }: { type: PaymentType; initialTo?: string; initialAmount?: string; back: { href: string; label: string } }) {
  const copy = COPY[type];
  const router = useRouter();
  const [step, setStep] = useState<"details" | "confirm" | "pin">("details");
  const [to, setTo] = useState(initialTo);
  const [amount, setAmount] = useState(initialAmount.replace(/\D/g, ""));
  const [quote, setQuote] = useState<Quote | null>(null);
  const [expiresAt, setExpiresAt] = useState(0);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<ApiFailure | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Pay a shop only: the in-app QR scanner is open (DESIGN.md Q1).
  const [scanning, setScanning] = useState(false);

  // Next 16 keeps this page's state when the person comes back to it: after a payment is done,
  // leave the flow ready for a new one (details step, nothing pending).
  function startOver() {
    setStep("details");
    setQuote(null);
    setPin("");
    setTo(initialTo);
    setAmount(initialAmount.replace(/\D/g, ""));
    setError(null);
    setInfo(null);
    setPending(false);
    setScanning(false);
  }

  function backToDetails(message?: string) {
    setStep("details");
    setQuote(null);
    setPin("");
    setInfo(message ?? null);
  }

  async function getQuote(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setInfo(null);
    try {
      const { data } = await api<Quote>("/api/v1/payments/quote", { body: { type, to: to.trim(), amount: Number(amount) } });
      setQuote(data);
      setExpiresAt(Date.now() + data.expires_in * 1000);
      setStep("confirm");
    } catch (err) {
      setError(asFailure(err));
    } finally {
      setPending(false);
    }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!quote) return;
    setPending(true);
    setError(null);
    try {
      const { data } = await api<ConfirmAnswer>("/api/v1/payments/confirm", { body: { quote_id: quote.quote_id, pin } });
      startOver();
      router.push(`/txn/${data.txn_id}?result=1`);
    } catch (err) {
      const f = asFailure(err);
      setPin("");
      setPending(false);
      // A refusal is recorded with a transaction id: show it on the result page like any outcome.
      const refused = f.body as Partial<ConfirmAnswer> | null;
      if (f.status === 422 && refused?.txn_id) {
        startOver();
        router.push(`/txn/${refused.txn_id}?result=1`);
        return;
      }
      if (["quote_expired", "quote_cancelled", "quote_used", "quote_not_found"].includes(f.code)) {
        backToDetails(f.message);
        return;
      }
      setError(f);
    }
  }

  const stepIndex = step === "details" ? 0 : step === "confirm" ? 1 : 2;

  return (
    <div className="max-w-xl">
      <PageHeader back={back} kicker={copy.kicker} title={copy.title} lead={step === "details" ? copy.lead : undefined} />
      <Steps current={stepIndex} labels={STEP_LABELS} />

      {info && (
        <Notice tone="info" className="mb-4">
          {info}
        </Notice>
      )}

      {step === "details" && (
        <form onSubmit={getQuote} noValidate className="grid gap-4">
          <ErrorNotice error={error} />
          {type === "merchant_pay" &&
            (scanning ? (
              <QrScanner
                onScan={(qr) => {
                  setScanning(false);
                  setTo(qr.to);
                  if (qr.amount) setAmount(qr.amount);
                  setError(null);
                  setInfo(qr.amount ? `Read from the QR: shop ${qr.to}, amount set by the shop. Check both, then see the fee.` : `Read from the QR: shop ${qr.to}. Enter the amount.`);
                }}
                onClose={() => setScanning(false)}
              />
            ) : (
              <Button variant="quiet" onClick={() => setScanning(true)} icon={<ScanLine aria-hidden size={18} strokeWidth={1.75} />}>
                Scan the shop&apos;s QR
              </Button>
            ))}
          <Field
            label={copy.toLabel}
            hint={copy.toHint}
            placeholder={copy.toPlaceholder}
            inputMode={copy.codeInput ? "text" : "numeric"}
            autoComplete="off"
            autoCapitalize="characters"
            value={to}
            onChange={(e) => setTo(copy.codeInput ? e.target.value.toUpperCase().replace(/[^AM0-9-]/g, "").slice(0, 13) : e.target.value.replace(/\D/g, "").slice(0, 11))}
            error={error?.fields.to}
          />
          <AmountField label="Amount" hint="Whole taka, Tk 1 to Tk 10,00,000" value={amount} onChange={setAmount} error={error?.fields.amount} />
          <Button type="submit" pending={pending} disabled={!to || !amount} icon={<ArrowRight aria-hidden size={18} strokeWidth={1.75} />}>
            See the fee and total
          </Button>
        </form>
      )}

      {step === "confirm" && quote && (
        <div className="grid gap-4">
          <h2 className="text-3xl font-bold">Check before you confirm</h2>
          <Panel>
            <p className="text-sm text-ink-3">{type === "send" ? "To" : type === "cash_in" ? "Into the wallet of" : "At"}</p>
            <p className="text-xl font-semibold">{quote.to.name}</p>
            <p className="stretch-semi text-sm tracking-[0.04em] text-ink-3">{type === "merchant_pay" ? `M-${quote.to.wallet_id}` : type === "cash_out" ? `A-${quote.to.wallet_id}` : fmtWallet(quote.to.wallet_id)}</p>
          </Panel>
          <FeeBox
            lines={[
              { label: "Amount", amount: quote.amount },
              { label: quote.fee === 0 ? "Fee" : <>Fee <span className="text-sm text-ink-3">({quote.fee_rule})</span></>, amount: quote.fee, fee: true },
            ]}
            total={quote.total}
            footer={
              <span className="flex flex-wrap justify-between gap-2">
                <span>
                  {copy.balanceWord} now {tk(quote.balance_before)}
                </span>
                <span className="font-semibold text-ink">
                  After {tk(quote.balance_after)}
                </span>
              </span>
            }
          />
          {!quote.enough_balance && (
            <Notice tone="error">
              Not enough {copy.balanceWord.toLowerCase()}. You have {tk(quote.balance_before)} and this needs {tk(quote.total)}.
            </Notice>
          )}
          <QuoteTimer until={expiresAt} onExpire={() => backToDetails("The quote expired after 5 minutes. Check the details and get a new one.")} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setStep("pin")} disabled={!quote.enough_balance} icon={<Check aria-hidden size={18} strokeWidth={1.75} />}>
              Confirm with PIN
            </Button>
            <Button variant="quiet" onClick={() => backToDetails()}>
              Change details
            </Button>
          </div>
        </div>
      )}

      {step === "pin" && quote && (
        <form onSubmit={confirm} noValidate className="grid gap-4">
          <ErrorNotice error={error?.code === "wrong_pin" ? null : error} />
          <p className="text-ink-2">
            {copy.title}: <b className="text-ink">{tk(quote.total)}</b> {type === "send" ? "to" : type === "cash_in" ? "for" : "at"} <b className="text-ink">{quote.to.name}</b>
            {quote.to.name.endsWith(".") ? "" : "."}
          </p>
          <PinField
            // The PIN step is its own screen; focus goes straight to its only field.
            autoFocus
            label="Your PIN"
            hint="3 wrong PINs cancel this payment."
            value={pin}
            onChange={setPin}
            error={error?.code === "wrong_pin" ? error.message : error?.fields.pin}
            autoComplete="current-password"
          />
          <QuoteTimer until={expiresAt} onExpire={() => backToDetails("The quote expired after 5 minutes. Check the details and get a new one.")} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" pending={pending} disabled={pin.length < 4}>
              {copy.action(quote)}
            </Button>
            <Button variant="quiet" onClick={() => setStep("confirm")} disabled={pending}>
              Back to the fee
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** "Quote valid for 4:12". Display only; the server enforces the 5 minutes. */
function QuoteTimer({ until, onExpire }: { until: number; onExpire: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.round((until - now) / 1000));
  useEffect(() => {
    if (left === 0) onExpire();
  }, [left, onExpire]);
  return (
    <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
      <Clock aria-hidden size={15} strokeWidth={1.75} />
      Quote valid for {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </p>
  );
}
