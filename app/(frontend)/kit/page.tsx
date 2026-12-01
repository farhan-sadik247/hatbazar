"use client";

// Component kit (farhan/frontend only): every shared piece with sample data, to check the look
// at 375 / 768 / 1280 px before the real screens use them. Sample values are fictional.

import { useState } from "react";
import { Send } from "lucide-react";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { AmountField, CheckField, Field, PinField, SelectField } from "@/frontend/components/ui/field";
import { Badge, OrderStatusBadge, RuleName, TxnStatusBadge } from "@/frontend/components/ui/badge";
import { FeeBox } from "@/frontend/components/ui/fee-box";
import { Steps } from "@/frontend/components/ui/steps";
import { MockSms } from "@/frontend/components/ui/mock-sms";
import { LedgerSlip } from "@/frontend/components/ui/ledger-slip";
import { ActivityRow, type HistoryRow } from "@/frontend/components/ui/activity-row";
import { StatusTrack } from "@/frontend/components/ui/status-track";
import { ProductSign } from "@/frontend/components/ui/product-sign";
import { Chip, EmptyState, Money, PageHeader, Panel, StatCard } from "@/frontend/components/ui/layout";
import { Notice } from "@/frontend/components/ui/notice";
import { ConfirmDialog } from "@/frontend/components/ui/confirm";
import { Loading } from "@/frontend/components/ui/loading";

const ROWS: HistoryRow[] = [
  { txn_id: "9KX2A7QP", type: "send", direction: "out", counterparty: { wallet_id: "01711000002", name: "Tanvir Hasan" }, amount: 500, fee: 5, effect_on_balance: -505, status: "success", rule: null, reason: null, channel: "app", occurred_at: "2026-11-29T04:02:00Z" },
  { txn_id: "H8SPLGSK", type: "cash_in", direction: "in", counterparty: { wallet_id: "01811000001", name: "Hatbazar Point Mirpur" }, amount: 2000, fee: 0, effect_on_balance: 2000, status: "success", rule: null, reason: null, channel: "web", occurred_at: "2026-11-28T10:15:00Z" },
  { txn_id: "MZX2X7S2", type: "merchant_pay", direction: "out", counterparty: { wallet_id: "01911000001", name: "Tong Cha Corner" }, amount: 7500, fee: 0, effect_on_balance: 0, status: "held", rule: "amount_spike", reason: null, channel: "app", occurred_at: "2026-11-28T08:40:00Z" },
  { txn_id: "EY7J2P92", type: "send", direction: "out", counterparty: { wallet_id: "01711000004", name: "Imran Hossain" }, amount: 30000, fee: 5, effect_on_balance: 0, status: "failed", rule: "daily_send_limit", reason: null, channel: "web", occurred_at: "2026-11-27T12:00:00Z" },
];

export default function KitPage() {
  const [amount, setAmount] = useState("500");
  const [pin, setPin] = useState("");
  const [chip, setChip] = useState("all");
  const [ask, setAsk] = useState(false);

  return (
    <>
      <PageHeader kicker="farhan/frontend · Step 0" title="Component kit" lead="Every shared component with fictional sample data. Screens in steps 1–6 are built only from these." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Buttons and chips">
          <div className="flex flex-wrap gap-2">
            <Button icon={<Send size={18} strokeWidth={1.75} aria-hidden />}>Send Tk 505</Button>
            <Button variant="quiet">Change amount</Button>
            <Button variant="danger" onClick={() => setAsk(true)}>
              Reject hold
            </Button>
            <Button pending>Confirming</Button>
            <LinkButton href="/" variant="quiet" size="sm">
              Home
            </LinkButton>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {["all", "held", "refused"].map((c) => (
              <Chip key={c} on={chip === c} onClick={() => setChip(c)}>
                {c === "all" ? "All" : c === "held" ? "Held" : "Refused"}
              </Chip>
            ))}
          </div>
        </Panel>

        <Panel title="Badges and notices">
          <div className="flex flex-wrap gap-2">
            <TxnStatusBadge status="success" />
            <TxnStatusBadge status="held" />
            <TxnStatusBadge status="failed" />
            <Badge tone="info">Info</Badge>
            <OrderStatusBadge status="out_for_delivery" />
            <OrderStatusBadge status="pending_payment" />
          </div>
          <div className="mt-4 grid gap-2">
            <Notice tone="ok">Sent. Tk 505 left your wallet.</Notice>
            <Notice tone="hold" title="Held for review">
              Rule <RuleName>velocity</RuleName>: 5 payments in 10 minutes. Your balance has not changed.
            </Notice>
            <Notice tone="error">Not enough balance. The wallet has Tk 1,235 and this needs Tk 4,343.</Notice>
          </div>
        </Panel>

        <Panel title="Fields">
          <div className="grid gap-4">
            <Field label="Receiver's wallet id" hint="11 digits, starts with 01" inputMode="numeric" defaultValue="01711000002" />
            <AmountField label="Amount" value={amount} onChange={setAmount} hint="Whole taka, up to Tk 10,00,000" />
            <PinField label="PIN" value={pin} onChange={setPin} error={pin && pin.length < 4 ? "The PIN is 4 or 5 digits." : undefined} />
            <SelectField label="City" options={["Dhaka", "Chattogram", "Sylhet"].map((c) => ({ value: c, label: c }))} />
            <CheckField label="I agree to the test-money terms." />
          </div>
        </Panel>

        <Panel title="Steps, fee box, mock SMS">
          <Steps current={1} />
          <FeeBox
            lines={[
              { label: "Amount", amount: 500 },
              { label: "Fee", amount: 5, fee: true },
            ]}
            total={505}
            footer="Balance after: Tk 2,905"
          />
          <FeeBox className="mt-4" lines={[{ label: "Amount", amount: 120 }, { label: "Fee", amount: 0, fee: true }]} total={120} />
          <div className="mt-4">
            <MockSms code="482913" to="01711000001" />
          </div>
        </Panel>

        <Panel title="Ledger slip">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <LedgerSlip
              txnId="9KX2A7QP"
              type="send"
              status="success"
              occurredAt="2026-11-29T04:02:00Z"
              channel="app"
              city="Dhaka"
              lines={[
                { account: "W-01711000001", name: "Farzana Akter", debit: 505, credit: 0 },
                { account: "W-01711000002", name: "Tanvir Hasan", debit: 0, credit: 500 },
                { account: "SYS-FEE", name: "Fee income", debit: 0, credit: 5 },
              ]}
              totalDebit={505}
              totalCredit={505}
              balanced
            />
            <LedgerSlip txnId="MZX2X7S2" type="merchant_pay" status="held" occurredAt="2026-11-28T08:40:00Z" lines={[]} totalDebit={0} totalCredit={0} balanced note="Held: nothing posted yet." />
          </div>
        </Panel>

        <Panel title="Activity rows">
          <ul>
            {ROWS.map((r) => (
              <ActivityRow key={r.txn_id} row={r} href="/kit" />
            ))}
          </ul>
        </Panel>

        <Panel title="Stat cards and money">
          <div className="grid gap-3 sm:grid-cols-2">
            <StatCard dark label="Unsettled takings" value={<Money amount={3460} className="text-white [&_small]:text-[#c9cff3]" />} note="Settles at 21:30 tonight" />
            <StatCard label="Payments today" value="23" note="2 held for review" />
          </div>
          <p className="mt-4">
            <Money amount={125000} className="text-5xl" />
          </p>
        </Panel>

        <Panel title="Order track and product signs">
          <StatusTrack
            status="out_for_delivery"
            method="mfs"
            history={[
              { at: "2026-11-27T05:00:00Z", status: "pending_payment" },
              { at: "2026-11-27T05:03:00Z", status: "paid" },
              { at: "2026-11-27T09:00:00Z", status: "packed" },
              { at: "2026-11-28T03:30:00Z", status: "out_for_delivery" },
            ]}
          />
          <div className="mt-5 grid grid-cols-3 gap-3">
            <ProductSign bn="চা" seed={1} />
            <ProductSign bn="মধু" seed={2} />
            <ProductSign bn="শাড়ি" seed={14} />
          </div>
        </Panel>

        <Panel title="Empty and loading">
          <EmptyState title="No orders yet" action={<LinkButton href="/store">Browse the Store</LinkButton>}>
            Your orders appear here after checkout.
          </EmptyState>
          <Loading label="Reading your balance" />
        </Panel>
      </div>

      <ConfirmDialog open={ask} title="Reject this hold?" confirmLabel="Reject hold" danger onConfirm={() => setAsk(false)} onCancel={() => setAsk(false)}>
        Nothing will post and the customer keeps their money. This cannot be undone.
      </ConfirmDialog>
    </>
  );
}
