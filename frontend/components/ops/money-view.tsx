"use client";

// Float and settlement: give an agent test e-money float (POST /api/v1/admin/float, debit
// SYS-ISSUE, credit A-<agent>) and settle every shop's unsettled takings now
// (POST /api/v1/ops/settle-all, the same job that runs at 21:30). Both ask first.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { tk, walletId } from "@/frontend/lib/format";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { AmountField, SelectField } from "@/frontend/components/ui/field";
import { ConfirmDialog } from "@/frontend/components/ui/confirm";
import { DataTable, Td, Th } from "@/frontend/components/ui/table";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";

type Agent = { wallet_id: string; name: string; city: string; balance: number | null };
type SettleAll = { shops: number; total: number; fees: number; settled: { merchant_code: string; txn_id: string; amount: number; fee: number; net: number }[] };

export function MoneyView() {
  return (
    <div className="grid gap-8">
      <PageHeader kicker="Ops desk" title="Float and settlement" lead="Test e-money for agents, and settling every shop's takings now instead of at 21:30." />
      <FloatPanel />
      <SettleAllPanel />
    </div>
  );
}

function FloatPanel() {
  const agents = useApi<{ users: Agent[] }>("/api/v1/admin/users", { role: "agent" });
  const [agent, setAgent] = useState("");
  const [amount, setAmount] = useState("");
  const [ask, setAsk] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [done, setDone] = useState<{ txn_id: string; text: string } | null>(null);
  const chosen = agents.data?.users.find((a) => a.wallet_id === agent);

  async function issue() {
    setPending(true);
    setError(null);
    try {
      const { data } = await api<{ txn_id: string; amount: number }>("/api/v1/admin/float", { body: { agent_wallet_id: agent, amount: Number(amount) } });
      setDone({ txn_id: data.txn_id, text: `${tk(data.amount)} of float issued to ${chosen?.name ?? agent}.` });
      setAmount("");
      agents.reload();
    } catch (err) {
      setError(asFailure(err));
    } finally {
      setPending(false);
      setAsk(false);
    }
  }

  return (
    <Panel title="Agent float">
      <form
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          setDone(null);
          setAsk(true);
        }}
        className="grid gap-4"
      >
        {done && (
          <Notice tone="ok">
            {done.text} <Link href={`/txn/${done.txn_id}`}>Ledger slip {done.txn_id}</Link>
          </Notice>
        )}
        <ErrorNotice error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Agent"
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            options={[{ value: "", label: "Choose an agent" }, ...(agents.data?.users ?? []).map((a) => ({ value: a.wallet_id, label: `${a.name} · ${walletId(a.wallet_id)} · float ${a.balance === null ? "–" : tk(a.balance)}` }))]}
            error={error?.fields.agent_wallet_id}
          />
          <AmountField label="Amount" hint="Up to Tk 10,00,000 at a time" value={amount} onChange={setAmount} error={error?.fields.amount} />
        </div>
        <div>
          <Button type="submit" disabled={!agent || !amount}>
            {amount ? `Issue ${tk(Number(amount))} of float` : "Issue float"}
          </Button>
        </div>
      </form>
      <ConfirmDialog open={ask} title={`Issue ${amount ? tk(Number(amount)) : ""} to ${chosen?.name ?? "this agent"}?`} confirmLabel="Issue the float" pending={pending} onConfirm={() => void issue()} onCancel={() => setAsk(false)}>
        Posts debit SYS-ISSUE, credit A-{agent}. Test money only. This cannot be undone.
      </ConfirmDialog>
    </Panel>
  );
}

function SettleAllPanel() {
  const [ask, setAsk] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [result, setResult] = useState<SettleAll | null>(null);

  async function settle() {
    setPending(true);
    setError(null);
    try {
      const { data } = await api<SettleAll>("/api/v1/ops/settle-all", { method: "POST" });
      setResult(data);
    } catch (err) {
      setError(asFailure(err));
    } finally {
      setPending(false);
      setAsk(false);
    }
  }

  return (
    <Panel title="Settle all shops">
      <p className="mb-4 max-w-2xl text-ink-2">Moves every shop&apos;s unsettled takings (MU-) to its settled balance (MS-), in full, with the settlement fee. The same job runs by itself every evening at 21:30.</p>
      <ErrorNotice error={error} className="mb-4" />
      <Button onClick={() => { setResult(null); setAsk(true); }}>Settle all shops now</Button>
      {result &&
        (result.shops === 0 ? (
          <Notice tone="info" className="mt-4">
            No shop had unsettled takings. Nothing moved.
          </Notice>
        ) : (
          <div className="mt-4 grid gap-3">
            <Notice tone="ok">
              Settled {result.shops} shop{result.shops === 1 ? "" : "s"}: {tk(result.total)}, fees {tk(result.fees)}.
            </Notice>
            <DataTable>
              <thead>
                <tr>
                  <Th>Shop</Th>
                  <Th>Transaction</Th>
                  <Th num>Amount</Th>
                  <Th num>Fee</Th>
                  <Th num>Net</Th>
                </tr>
              </thead>
              <tbody>
                {result.settled.map((s) => (
                  <tr key={s.txn_id}>
                    <Td className="stretch-semi">{s.merchant_code}</Td>
                    <Td>
                      <Link href={`/txn/${s.txn_id}`} className="stretch-semi tracking-[0.04em]">
                        {s.txn_id}
                      </Link>
                    </Td>
                    <Td num>{tk(s.amount)}</Td>
                    <Td num>{tk(s.fee)}</Td>
                    <Td num>{tk(s.net)}</Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>
        ))}
      <ConfirmDialog open={ask} title="Settle every shop now?" confirmLabel="Settle all shops" pending={pending} onConfirm={() => void settle()} onCancel={() => setAsk(false)}>
        Every shop with unsettled takings is settled in full, with the fee. This cannot be undone.
      </ConfirmDialog>
    </Panel>
  );
}
