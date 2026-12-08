"use client";

// One page, four steps, each its own screen: Details → Fee and total → PIN → Result.
//   Details        POST /api/v1/payments/quote   (nothing moves; the quote lives 5 minutes)
//   Fee and total  shows ONLY what the quote returned (AGENTS.md rule 1)
//   PIN            POST /api/v1/payments/confirm (uses the quote once)
//   Result         /txn/<id>?result=1, already built (W7 Sent, W9 Held, or Not sent)
// The fee screen and the PIN screen are never the same screen (AGENTS.md rule 9). The PIN is
// kept in state only while it is typed and is cleared after every try.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ScanLine } from "lucide-react";
import { api, ApiFailure, asFailure } from "@/frontend/lib/api";
import { tk, walletId } from "@/frontend/lib/format";
import { AmountField, Field, PinField } from "@/frontend/components/ui/field";
import { FeeBox } from "@/frontend/components/ui/fee-box";
import { Button } from "@/frontend/components/ui/button";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Steps } from "@/frontend/components/ui/steps";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { actionLabel, cleanTo, clock, outcomeFor, PAYMENT_COPY, WRONG_PINS_BEFORE_CANCEL, type PaymentType, type Quote } from "./payment-helpers";
import { QrScanner } from "./qr-scanner";

type Step = "details" | "fee" | "pin";
const STEP_INDEX: Record<Step, number> = { details: 0, fee: 1, pin: 2 };
const STEP_TITLE: Record<Step, string> = { details: "Who and how much", fee: "Check the fee and total", pin: "Enter your PIN" };

export function PaymentFlow({
  type,
  initialTo = "",
  initialAmount = "",
  back,
}: {
  type: PaymentType;
  initialTo?: string;
  initialAmount?: string;
  back?: { href: string; label: string };
}) {
  const copy = PAYMENT_COPY[type];
  const router = useRouter();

  const [step, setStep] = useState<Step>("details");
  const [to, setTo] = useState(initialTo);
  const [amount, setAmount] = useState(initialAmount);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(0);
  const [pin, setPin] = useState("");
  const [pinTries, setPinTries] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [pending, setPending] = useState(false);
  // Pay a shop only: the in-app QR scanner is open (DESIGN.md Q1). Typing the code always works.
  const [scanning, setScanning] = useState(false);
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // Each step is a new screen: move focus to its heading so a screen reader announces it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  // Count the quote down; when it runs out, go back to Details (the server refuses it anyway).
  useEffect(() => {
    if (!quote || step === "details") return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= expiresAt) {
        setQuote(null);
        setPin("");
        setError(null);
        setNotice("The quote expired, check again.");
        setStep("details");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [quote, step, expiresAt]);

  function startOver(message: string) {
    setQuote(null);
    setPin("");
    setPinTries(0);
    setError(null);
    setNotice(message);
    setStep("details");
  }

  // Next keeps a page's state when the person comes back to it, so a finished payment must leave
  // a fresh form behind: step 1, empty fields, no old quote, no PIN.
  function finish(txnId: string) {
    setStep("details");
    setTo("");
    setAmount("");
    setQuote(null);
    setPin("");
    setPinTries(0);
    setNotice(null);
    setError(null);
    setScanning(false);
    router.push(`/txn/${encodeURIComponent(txnId)}?result=1`);
  }

  async function getQuote(e: FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    const target = cleanTo(to);
    const missing: Record<string, string> = {};
    if (!target) missing.to = copy.toMissing;
    if (!amount) missing.amount = "Enter an amount in whole taka.";
    if (Object.keys(missing).length > 0) {
      setNotice(null);
      setError(new ApiFailure(422, "validation", "Some fields need fixing.", missing));
      return;
    }
    busy.current = true;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const { data } = await api<Quote>("/api/v1/payments/quote", { body: { type, to: target, amount: Number(amount) } });
      const t = Date.now();
      setQuote(data);
      setNow(t);
      setExpiresAt(t + data.expires_in * 1000);
      setPin("");
      setPinTries(0);
      setStep("fee");
    } catch (err) {
      setError(asFailure(err));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!quote || busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      // 201 posted, 202 held: both come back as a success with the new transaction's id.
      const { data } = await api<{ txn_id: string }>("/api/v1/payments/confirm", { body: { quote_id: quote.quote_id, pin } });
      finish(data.txn_id);
    } catch (err) {
      const f = asFailure(err);
      const out = outcomeFor(f);
      if (out.kind === "result") {
        finish(out.txnId);
      } else if (out.kind === "wrong_pin") {
        const tries = pinTries + 1;
        setPinTries(tries);
        // The third wrong PIN cancels the quote on the server: nothing left to retry here.
        if (tries >= WRONG_PINS_BEFORE_CANCEL) startOver(`${f.message} Start again.`);
        else setError(f);
      } else if (out.kind === "start_again") {
        startOver(out.used ? `${f.message} Check your history before you start again.` : `${f.message} Start again.`);
      } else if (out.kind === "too_many") {
        setError(new ApiFailure(429, f.code, "Too many tries. Wait 15 minutes and try again.", f.fields, f.body));
      } else {
        setError(f);
      }
    } finally {
      // Never keep a PIN: empty it after every try, whatever the answer.
      setPin("");
      busy.current = false;
      setPending(false);
    }
  }

  const fields = error?.fields ?? {};
  const remaining = quote ? Math.max(0, Math.ceil((expiresAt - now) / 1000)) : 0;

  return (
    <div className="max-w-xl">
      <PageHeader back={back} kicker={copy.kicker} title={copy.title} />
      <Steps current={STEP_INDEX[step]} />
      <h2 ref={heading} tabIndex={-1} className="mb-4 text-[19px] font-semibold outline-none">
        {STEP_TITLE[step]}
      </h2>

      {notice && (
        <Notice tone="info" className="mb-4">
          {notice}
        </Notice>
      )}
      <ErrorNotice error={error} className="mb-4" />

      {step === "details" && (
        <form onSubmit={getQuote} noValidate className="grid gap-5">
          {type === "merchant_pay" &&
            (scanning ? (
              <QrScanner
                onScan={(qr) => {
                  setScanning(false);
                  setTo(qr.to);
                  if (qr.amount) setAmount(qr.amount);
                  setError(null);
                  setNotice(qr.amount ? `Read from the QR: shop ${qr.to}, amount set by the shop. Check both, then see the fee.` : `Read from the QR: shop ${qr.to}. Enter the amount.`);
                }}
                onClose={() => setScanning(false)}
              />
            ) : (
              <Button variant="quiet" className="justify-self-start" onClick={() => setScanning(true)} icon={<ScanLine aria-hidden size={18} strokeWidth={1.75} />}>
                Scan the shop&apos;s QR
              </Button>
            ))}
          <Field label={copy.toLabel} hint={copy.toHint} placeholder={copy.toPlaceholder} value={to} onChange={(e) => setTo(e.target.value)} error={fields.to} autoComplete="off" inputMode={type === "send" || type === "cash_in" ? "numeric" : "text"} />
          <AmountField label="Amount" hint="Whole taka, Tk 1 to Tk 10,00,000" placeholder="0" value={amount} onChange={setAmount} error={fields.amount} />
          <Button type="submit" pending={pending}>
            Continue
          </Button>
        </form>
      )}

      {step === "fee" && quote && (
        <div className="grid gap-4">
          <Panel>
            <p className="text-sm text-ink-3">{copy.toRole}</p>
            <p className="text-lg font-semibold">{quote.to.name}</p>
            <p className="stretch-semi tracking-[0.04em] text-ink-2">{walletId(quote.to.wallet_id)}</p>
          </Panel>

          {/* Amount, fee, total and balances are exactly what the quote returned. */}
          <FeeBox
            lines={[
              { label: "Amount", amount: quote.amount },
              { label: `Fee · ${quote.fee_rule}`, amount: quote.fee, fee: true },
            ]}
            total={quote.total}
            footer={
              <>
                {copy.balanceLabel}: <span className="stretch-semi font-semibold">{tk(quote.balance_before)}</span> → <span className="stretch-semi font-semibold">{tk(quote.balance_after)}</span>
              </>
            }
          />

          {!quote.enough_balance && <Notice tone="error">{copy.lowBalance(quote.balance_before, quote.total)}</Notice>}
          <p className="text-sm text-ink-3">This quote is valid for {clock(remaining)}.</p>

          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!quote.enough_balance}
              onClick={() => {
                setError(null);
                setStep("pin");
              }}
            >
              {actionLabel(type, quote.total)}
            </Button>
            <Button variant="quiet" onClick={() => startOver("Change the details and check the fee again.")}>
              Change details
            </Button>
          </div>
        </div>
      )}

      {step === "pin" && quote && (
        <form onSubmit={confirm} noValidate className="grid gap-5">
          <Panel>
            <p className="text-[15px]">
              {copy.toRole}: <span className="font-semibold">{quote.to.name}</span> · Total <span className="stretch-semi font-semibold">{tk(quote.total)}</span>
            </p>
            <p className="mt-1 text-sm text-ink-3">Quote valid for {clock(remaining)}.</p>
          </Panel>
          <PinField label="Your PIN" hint="4 or 5 digits. It is checked and never kept." value={pin} onChange={setPin} error={fields.pin} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" pending={pending} disabled={pin.length < 4}>
              Confirm with PIN
            </Button>
            <Button
              variant="quiet"
              disabled={pending}
              onClick={() => {
                setPin("");
                setError(null);
                setStep("fee");
              }}
            >
              Back to fee and total
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
