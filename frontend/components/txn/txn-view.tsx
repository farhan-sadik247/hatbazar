"use client";

// W7 / W9: a transaction with its ledger slip and audit trail (GET /api/v1/txn/:id).
// With ?result=1 it is the result screen after a payment: posted, held or refused.

import { useParams, useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { homeFor, useMe } from "@/frontend/lib/session";
import { dateTime, humanize, tk, txnType, walletId } from "@/frontend/lib/format";
import { LedgerSlip, type SlipLine } from "@/frontend/components/ui/ledger-slip";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { RuleName, TxnStatusBadge } from "@/frontend/components/ui/badge";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { Loading } from "@/frontend/components/ui/loading";

type Party = { wallet_id: string; name: string } | null;
export type TxnDetail = {
  transaction: {
    txn_id: string;
    type: string;
    status: string;
    amount: number;
    fee: number;
    from: Party;
    to: Party;
    channel: string;
    city: string;
    rule: string | null;
    reason: string | null;
    merchant_code: string | null;
    provider_ref: string | null;
    occurred_at: string;
  };
  ledger: { lines: SlipLine[]; total_debit: number; total_credit: number; balanced: boolean; note: string };
  audit: { at: string; actor: string | null; action: string; rule: string | null; detail: string | null }[];
};

/** Wallet payments: their page says HatPay. Store / Bazar payments keep their own words. */
const HATPAY_TYPES = new Set(["send", "cash_in", "cash_out", "merchant_pay"]);

const DONE_WORD: Record<string, string> = {
  send: "Sent",
  merchant_pay: "Paid",
  cash_out: "Cashed out",
  cash_in: "Cashed in",
  settlement: "Settled",
};

export function TxnView() {
  const { id } = useParams<{ id: string }>();
  const result = useSearchParams().get("result") === "1";
  const me = useMe();
  const { data, error, loading, reload } = useApi<TxnDetail>(`/api/v1/txn/${encodeURIComponent(id)}`);

  if (loading && !data) return <Loading label="Reading the transaction" />;
  if (error && !data) {
    return (
      <div className="max-w-xl">
        <PageHeader back={{ href: homeFor(me.role), label: "Back" }} title="Transaction" />
        <ErrorNotice error={error} />
      </div>
    );
  }
  if (!data) return null;

  const t = data.transaction;
  const iSent = t.from?.wallet_id === me.wallet_id;

  return (
    <div>
      <PageHeader
        back={{ href: me.role === "customer" ? "/wallet" : homeFor(me.role), label: me.role === "customer" ? "Wallet home" : "Back" }}
        kicker={HATPAY_TYPES.has(t.type) ? `HatPay · ${txnType(t.type)}` : t.type === "settlement" ? `HatPay QR · ${txnType(t.type)}` : txnType(t.type)}
        title={result ? (t.status === "success" ? (DONE_WORD[t.type] ?? "Done") : t.status === "held" ? "Held for review" : "Not sent") : "Transaction"}
        actions={
          t.status === "held" ? (
            <Button variant="quiet" size="sm" onClick={reload} pending={loading} icon={<RefreshCw aria-hidden size={16} strokeWidth={1.75} />}>
              Check again
            </Button>
          ) : undefined
        }
      />

      {result && t.status === "success" && (
        <Notice tone="ok" className="mb-5 max-w-xl">
          {tk(t.amount)} {iSent ? `to ${t.to?.name ?? "the other party"}` : `from ${t.from?.name ?? "the other party"}`}
          {t.fee > 0 && iSent ? `, plus a ${tk(t.fee)} fee` : ""}. The ledger balances.
        </Notice>
      )}
      {t.status === "held" && (
        <Notice tone="hold" title="Held for review" className="mb-5 max-w-xl">
          {t.rule && (
            <>
              Rule <RuleName>{t.rule}</RuleName>.{" "}
            </>
          )}
          {t.reason ?? "The ops desk will release or reject it."} Your balance has not changed.
        </Notice>
      )}
      {t.status === "failed" && (
        <Notice tone="error" title="Refused: nothing moved" className="mb-5 max-w-xl">
          {t.rule && (
            <>
              Rule <RuleName>{t.rule}</RuleName>.{" "}
            </>
          )}
          {t.reason ?? "The payment was refused."}
        </Notice>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div className="grid gap-6">
          <Panel title="Details">
            <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-2.5 text-[15px]">
              <Row label="Status">
                <TxnStatusBadge status={t.status} />
              </Row>
              <Row label="Transaction id">
                <span className="stretch-semi font-semibold tracking-[0.04em]">{t.txn_id}</span>
              </Row>
              <Row label="Amount">{tk(t.amount)}</Row>
              <Row label="Fee">{t.fee === 0 ? "Free" : tk(t.fee)}</Row>
              {t.from && (
                <Row label="From">
                  {t.from.name} <span className="text-ink-3">· {walletId(t.from.wallet_id)}</span>
                </Row>
              )}
              {t.to && (
                <Row label="To">
                  {t.to.name} <span className="text-ink-3">· {t.merchant_code ?? walletId(t.to.wallet_id)}</span>
                </Row>
              )}
              <Row label="When">{dateTime(t.occurred_at)}</Row>
              <Row label="Channel">
                {humanize(t.channel)}, {t.city}
              </Row>
              {t.provider_ref && (
                <Row label="Provider ref">
                  <span className="stretch-semi tracking-[0.04em]">{t.provider_ref}</span>
                </Row>
              )}
            </dl>
          </Panel>

          <Panel title="Audit trail">
            {data.audit.length === 0 ? (
              <p className="text-ink-3">No audit lines.</p>
            ) : (
              <ol className="grid gap-3">
                {data.audit.map((a, i) => (
                  <li key={i} className="border-l-2 border-line pl-3">
                    <p className="text-sm">
                      <b className="font-semibold">{humanize(a.action)}</b>
                      {a.rule && (
                        <>
                          {" "}
                          · <RuleName>{a.rule}</RuleName>
                        </>
                      )}
                    </p>
                    <p className="text-[13px] text-ink-3">
                      {dateTime(a.at)}
                      {a.actor ? ` · ${a.actor}` : ""}
                    </p>
                    {a.detail && <p className="mt-0.5 text-[13px] text-ink-2">{a.detail}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="grid gap-4">
          <LedgerSlip
            txnId={t.txn_id}
            type={t.type}
            status={t.status}
            occurredAt={t.occurred_at}
            channel={t.channel}
            city={t.city}
            lines={data.ledger.lines}
            totalDebit={data.ledger.total_debit}
            totalCredit={data.ledger.total_credit}
            balanced={data.ledger.balanced}
            note={data.ledger.note}
          />
          {result && me.role === "customer" && (
            <div className="flex flex-wrap gap-2">
              <LinkButton href="/wallet">Back to wallet</LinkButton>
              <LinkButton href="/wallet/history" variant="quiet">
                See history
              </LinkButton>
            </div>
          )}
          {result && me.role === "merchant" && (
            <div className="flex flex-wrap gap-2">
              <LinkButton href="/merchant">Back to today</LinkButton>
              <LinkButton href="/merchant/history" variant="quiet">
                See history
              </LinkButton>
            </div>
          )}
          {result && me.role === "agent" && (
            <div className="flex flex-wrap gap-2">
              <LinkButton href="/agent/cash-in">Another cash-in</LinkButton>
              <LinkButton href="/agent" variant="quiet">
                Agent desk
              </LinkButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}
