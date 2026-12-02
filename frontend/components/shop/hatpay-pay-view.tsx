"use client";

// S3b: pay a Store or Bazar order from the buyer's own HatPay wallet (docs/API.md step 9b).
//   1 Checkout (done) → 2 Fee and total (GET /api/v1/orders/:id/hatpay) → 3 PIN → 4 Result
// Confirm and PIN are separate screens (AGENTS.md rule 9). Every number comes from the server:
// the total, the fee, the balance before and after, and the balance once paid.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Check, Wallet } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { orderStatus, tk } from "@/frontend/lib/format";
import { STORE_PATH, type HatpayConfirm, type HatpayResult, type ShopStore } from "@/frontend/lib/shop-types";
import { FeeBox } from "@/frontend/components/ui/fee-box";
import { PinField } from "@/frontend/components/ui/field";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Steps } from "@/frontend/components/ui/steps";
import { RuleName } from "@/frontend/components/ui/badge";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

const STEP_LABELS = ["Checkout", "Fee and total", "PIN", "Result"];

export function HatpayPayView() {
  const { id } = useParams<{ id: string }>();
  const valid = /^\d+$/.test(id);
  const page = useApi<HatpayConfirm>(valid ? `/api/v1/orders/${id}/hatpay` : null);
  const [step, setStep] = useState<"confirm" | "pin" | "result">("confirm");
  const [pin, setPin] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [result, setResult] = useState<HatpayResult | null>(null);
  const q = page.data;
  const store: ShopStore = q?.store ?? "shop";
  const back = { href: `/orders/${id}`, label: `Order ${id}` };

  async function pay(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { data } = await api<HatpayResult>(`/api/v1/orders/${id}/hatpay`, { body: { pin } });
      setResult(data);
      setStep("result");
    } catch (err) {
      const f = asFailure(err);
      // Not enough balance is recorded as a failed checkout: show it as an outcome, not a form error.
      const refused = f.body as Partial<HatpayResult> | null;
      if (f.status === 422 && refused?.status === "failed") {
        setResult(refused as HatpayResult);
        setStep("result");
      } else {
        setError(f);
      }
    } finally {
      setPin("");
      setPending(false);
    }
  }

  if (!valid) return <Notice tone="error">No such order.</Notice>;
  if (page.loading && !q) return <Loading label="Opening the payment" />;

  const stepIndex = step === "confirm" ? 1 : step === "pin" ? 2 : 3;

  return (
    <div className="max-w-xl">
      <PageHeader back={back} kicker="HatPay · Pay for an order" title={`Pay order ${id}`} />
      <Steps current={stepIndex} labels={STEP_LABELS} />
      <ErrorNotice error={page.error} className="mb-4" />

      {q && !q.payable && step !== "result" && (
        <div className="grid gap-4">
          <Notice tone="info" title="Nothing to pay">
            Order {q.order_id} is {orderStatus(q.status).toLowerCase()}; it is not waiting for payment.
          </Notice>
          <LinkButton href={back.href}>Go to the order</LinkButton>
        </div>
      )}

      {q && q.payable && step === "confirm" && (
        <div className="grid gap-4">
          <h2 className="text-3xl font-bold">Check before you confirm</h2>
          <Panel>
            <p className="text-sm text-ink-3">Pay to</p>
            <p className="text-xl font-semibold">{q.pay_to}</p>
            <p className="text-sm text-ink-3">
              From your HatPay wallet <span className="stretch-semi tracking-[0.04em]">{q.pay_from}</span>
            </p>
          </Panel>
          <FeeBox
            lines={[
              { label: `Order ${q.order_id}`, amount: q.amount },
              { label: "Fee", amount: q.fee, fee: true },
            ]}
            total={q.amount}
            footer={
              <span className="flex flex-wrap justify-between gap-2">
                <span>Balance now {tk(q.balance)}</span>
                <span className="font-semibold text-ink">After {tk(q.balance_after)}</span>
              </span>
            }
          />
          {store === "market" && <p className="text-sm text-ink-3">The money waits in escrow and reaches the seller only after you confirm delivery.</p>}
          {!q.enough_balance && (
            <Notice tone="error" title="Not enough balance">
              You have {tk(q.balance)} and this order needs {tk(q.amount)}. Add money at a Hatbazar Point agent, then come back, or cancel the order from its page.
            </Notice>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setStep("pin")} disabled={!q.enough_balance} icon={<Check aria-hidden size={18} strokeWidth={1.75} />}>
              Confirm with PIN
            </Button>
            <LinkButton href={back.href} variant="quiet">
              Not now
            </LinkButton>
          </div>
        </div>
      )}

      {q && q.payable && step === "pin" && (
        <form onSubmit={pay} noValidate className="grid gap-4">
          <ErrorNotice error={error?.code === "wrong_pin" ? null : error} />
          <p className="text-ink-2">
            Pay <b className="text-ink">{tk(q.amount)}</b> to <b className="text-ink">{q.pay_to}</b> from your HatPay wallet.
          </p>
          <PinField
            // The PIN step is its own screen; focus goes straight to its only field.
            autoFocus
            label="Your HatPay PIN"
            hint="The PIN you sign in with. Too many wrong PINs lock the wallet for a while."
            value={pin}
            onChange={setPin}
            error={error?.code === "wrong_pin" ? error.message : error?.fields.pin}
            autoComplete="current-password"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" pending={pending} disabled={pin.length < 4} icon={<Wallet aria-hidden size={18} strokeWidth={1.75} />}>
              Pay {tk(q.amount)}
            </Button>
            <Button
              variant="quiet"
              onClick={() => {
                setStep("confirm");
                setError(null);
              }}
              disabled={pending}
            >
              Back to the total
            </Button>
          </div>
        </form>
      )}

      {step === "result" && result && (
        <div className="grid gap-4">
          {result.status === "success" ? (
            <Notice tone="ok" title={`Paid ${tk(result.amount)}`}>
              Order {id} is paid from your HatPay wallet. Your balance is now {tk(result.balance)}.
            </Notice>
          ) : result.status === "held" ? (
            <Notice tone="hold" title="Held for review">
              Several payment attempts close together (rule <RuleName>{result.rule ?? "checkout_velocity"}</RuleName>). The ops desk will look at it. Nothing has been taken from your wallet yet.
            </Notice>
          ) : (
            <Notice tone="error" title="Not paid">
              {result.reason ?? "The payment was refused. Nothing was taken."}
            </Notice>
          )}
          <p className="text-sm text-ink-3">
            Transaction{" "}
            <Link href={`/txn/${result.txn_id}`} className="stretch-semi font-semibold tracking-[0.04em]">
              {result.txn_id}
            </Link>
          </p>
          <div className="flex flex-wrap gap-2">
            <LinkButton href={back.href}>Go to the order</LinkButton>
            {result.status === "success" && (
              <LinkButton href={STORE_PATH[store]} variant="quiet">
                Keep shopping
              </LinkButton>
            )}
            {result.status === "failed" && (
              <LinkButton href="/wallet" variant="quiet">
                Open my wallet
              </LinkButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
