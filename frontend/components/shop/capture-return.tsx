"use client";

// Back from Test MFS with only the payment id: the shop server checks the payment itself
// (POST /api/v1/orders/:id/capture). Only an approved payment for exactly the order total marks it
// paid; 202 is held (checkout_velocity); 422 is declined or amount_mismatch, nothing taken.

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiFailure, asFailure } from "@/frontend/lib/api";
import type { CaptureResult } from "@/frontend/lib/shop-types";
import { PageHeader } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { RuleName } from "@/frontend/components/ui/badge";
import { Loading } from "@/frontend/components/ui/loading";

export function CaptureReturn() {
  const params = useSearchParams();
  const router = useRouter();
  const order = params.get("order") ?? "";
  const payment = params.get("payment") ?? "";
  // Results are kept per payment id: Next 16 keeps this page's state when the buyer comes back to
  // /orders/return with a new payment (after "Pay again"), so an old result must not show for it.
  const [results, setResults] = useState<Record<string, { status: number; data: CaptureResult } | ApiFailure>>({});
  const [paying, setPaying] = useState(false);
  // A capture counts once (409 payment_used after): never send the same payment twice,
  // even in React's dev double-run or when this page is shown again.
  const sent = useRef(new Set<string>());

  const valid = /^\d+$/.test(order) && /^PAY[A-Z0-9]{5}$/.test(payment);

  useEffect(() => {
    if (!valid || sent.current.has(payment)) return;
    sent.current.add(payment);
    const save = (v: { status: number; data: CaptureResult } | ApiFailure) => setResults((m) => ({ ...m, [payment]: v }));
    api<CaptureResult>(`/api/v1/orders/${order}/capture`, { body: { payment_id: payment } })
      .then(save)
      .catch((err) => {
        const f = asFailure(err);
        // A refused capture is still a result (failed checkout row, nothing taken).
        const body = f.body as CaptureResult | null;
        save(f.status === 422 && body?.status === "failed" ? { status: 422, data: body } : f);
      });
  }, [valid, order, payment]);

  async function payAgain() {
    setPaying(true);
    try {
      const { data } = await api<{ payment: { payment_id: string } }>(`/api/v1/orders/${order}/pay`, { method: "POST" });
      setPaying(false);
      router.push(`/mock-pay/${data.payment.payment_id}?order=${order}`);
    } catch (err) {
      setResults((m) => ({ ...m, [payment]: asFailure(err) }));
      setPaying(false);
    }
  }

  if (!valid) return <Notice tone="error">This return link is not complete. Open the order from your orders.</Notice>;

  const got = results[payment];
  const error = got instanceof ApiFailure ? got : null;
  const r = got && !(got instanceof ApiFailure) ? got.data : undefined;
  return (
    <div className="max-w-xl">
      <PageHeader kicker={`Order ${order}`} title={!r ? "Checking the payment" : r.status === "success" ? "Paid" : r.status === "held" ? "Held for review" : "Not paid"} />
      {!r && !error && <Loading label="The server is checking the payment with Test MFS" />}
      <ErrorNotice error={error} className="mb-4" />
      {r?.status === "success" && (
        <Notice tone="ok" title="The server checked the payment">
          Test MFS approved exactly the order total, so the order is paid. Transaction {r.txn_id}.
        </Notice>
      )}
      {r?.status === "held" && (
        <Notice tone="hold" title="Held for review">
          {r.rule && (
            <>
              Rule <RuleName>{r.rule}</RuleName>.{" "}
            </>
          )}
          {r.reason ?? "The ops desk will release or reject it."}
        </Notice>
      )}
      {r?.status === "failed" && (
        <Notice tone="error" title="Nothing was taken">
          {r.rule && (
            <>
              Rule <RuleName>{r.rule}</RuleName>.{" "}
            </>
          )}
          {r.reason ?? "The payment was declined."} The order is still waiting for payment.
        </Notice>
      )}
      {(r || error) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {r?.status === "failed" && (
            <Button onClick={() => void payAgain()} pending={paying}>
              Pay again
            </Button>
          )}
          <LinkButton href={`/orders/${order}`} variant={r?.status === "failed" ? "quiet" : "primary"}>
            See the order
          </LinkButton>
        </div>
      )}
    </div>
  );
}
