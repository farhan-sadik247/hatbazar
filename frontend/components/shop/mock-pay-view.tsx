"use client";

// S3: the Test MFS payment page. It stands in for an outside MFS provider: its own look
// (neel-deep header), its own test number and PIN, and a test switch to approve the full amount,
// approve Tk 100 less, or decline. Approving here does NOT pay the order: the provider sends the
// buyer back with only the payment id, and the shop server checks the payment itself (/orders/return).

import { useState, type FormEvent } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { tk } from "@/frontend/lib/format";
import { Field, PinField } from "@/frontend/components/ui/field";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";
import { cn } from "@/frontend/lib/cn";

type PayPage = {
  provider: string;
  payment_id: string;
  pay_to: string;
  amount: number;
  status: string;
  approved_amount: number | null;
  test_credentials: { msisdn: string; pin: string };
};
type Decided = { payment_id: string; status: string; amount: number; approved_amount: number | null; reason: string | null; return_to: { path: string; body: { payment_id: string } } };
type Mode = "normal" | "short" | "decline";

const MODES: { mode: Mode; title: string; note: string }[] = [
  { mode: "normal", title: "Approve", note: "The full amount" },
  { mode: "short", title: "Approve Tk 100 less", note: "Shows amount_mismatch" },
  { mode: "decline", title: "Decline", note: "Nothing is approved" },
];

export function MockPayView() {
  const { id } = useParams<{ id: string }>();
  const order = useSearchParams().get("order");
  const router = useRouter();
  const page = useApi<PayPage>(`/api/mock-mfs/payments/${encodeURIComponent(id)}`);
  const [msisdn, setMsisdn] = useState("");
  const [pin, setPin] = useState("");
  const [mode, setMode] = useState<Mode>("normal");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const p = page.data;

  // The order number comes from the return path the provider gives back, or from ?order=.
  const orderFrom = (path: string) => /\/orders\/(\d+)\//.exec(path)?.[1] ?? order;

  async function pay(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { data } = await api<Decided>(`/api/mock-mfs/payments/${encodeURIComponent(id)}/pay`, { body: { msisdn, pin, mode } });
      const o = orderFrom(data.return_to.path);
      setPin("");
      setPending(false);
      router.push(`/orders/return?order=${o}&payment=${data.payment_id}`);
    } catch (err) {
      setError(asFailure(err));
      setPin("");
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <div className="overflow-hidden rounded-card border border-line bg-surface">
        <div className="bg-neel-fill-deep px-5 py-4 text-white">
          <p className="stretch-narrow text-2xl font-bold">Test MFS</p>
          <p className="text-[13px] text-[#c9cff3]">Mock MFS service, test money. Not part of Hatbazar.</p>
        </div>

        <div className="p-5">
          <ErrorNotice error={page.error} className="mb-4" />
          {page.loading && !p ? (
            <Loading label="Opening the payment" />
          ) : p && p.status !== "created" ? (
            <div className="grid gap-4">
              <Notice tone="info" title={`This payment is already ${p.status}`}>
                Payment {p.payment_id} for {tk(p.amount)} was decided before. Go back to the order to check it or pay again.
              </Notice>
              {order && <LinkButton href={`/orders/return?order=${order}&payment=${p.payment_id}`}>Return to Hatbazar</LinkButton>}
            </div>
          ) : p ? (
            <form onSubmit={pay} noValidate className="grid gap-4">
              <div className="rounded-field bg-paper px-4 py-3">
                <p className="text-sm text-ink-3">Pay to</p>
                <p className="font-semibold">{p.pay_to}</p>
                <p className="stretch-narrow mt-1 text-4xl font-bold">{tk(p.amount)}</p>
                <p className="stretch-semi text-xs tracking-[0.04em] text-ink-3">Payment {p.payment_id}</p>
              </div>

              <Field label="MFS number" hint={`Test number: ${p.test_credentials.msisdn}`} inputMode="numeric" autoComplete="off" value={msisdn} onChange={(e) => setMsisdn(e.target.value.replace(/\D/g, "").slice(0, 11))} error={error?.fields.msisdn} />
              <PinField label="MFS PIN" hint={`Test PIN: ${p.test_credentials.pin}`} length={4} value={pin} onChange={setPin} error={error?.code === "mock_pay_wrong_pin" ? error.message : error?.fields.pin} autoComplete="off" />

              <fieldset>
                <legend className="mb-2 text-[15px] font-semibold">Test switch</legend>
                <div className="grid gap-2">
                  {MODES.map((m) => (
                    <label key={m.mode} className={cn("flex cursor-pointer items-center gap-3 rounded-field border-[1.5px] px-3.5 py-2.5", mode === m.mode ? "border-neel-deep bg-neel-wash" : "border-line")}>
                      <input type="radio" name="mode" checked={mode === m.mode} onChange={() => setMode(m.mode)} className="size-4 accent-neel-deep" />
                      <span>
                        <span className="block font-semibold">{m.title}</span>
                        <span className="block text-[13px] text-ink-3">{m.note}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <ErrorNotice error={error && error.code !== "mock_pay_wrong_pin" ? error : null} />
              <Button type="submit" pending={pending} disabled={msisdn.length !== 11 || pin.length < 4} className="bg-neel-fill-deep">
                {mode === "decline" ? "Decline" : `Pay ${tk(p.amount)}`}
              </Button>
              {order && (
                <LinkButton href={`/orders/${order}`} variant="quiet">
                  Cancel and go back
                </LinkButton>
              )}
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
