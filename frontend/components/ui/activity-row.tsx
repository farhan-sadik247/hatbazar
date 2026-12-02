import Link from "next/link";
import { ArrowDownLeft, ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, Ban, Hourglass, QrCode, Send } from "lucide-react";
import { cn } from "@/frontend/lib/cn";
import { dateTime, signedTk, tk, txnType } from "@/frontend/lib/format";
import { RuleName, TxnStatusBadge } from "./badge";

/** One row of GET /api/v1/history. */
export type HistoryRow = {
  txn_id: string;
  type: string;
  direction: "in" | "out";
  counterparty: { wallet_id: string; name: string } | null;
  amount: number;
  fee: number;
  effect_on_balance: number;
  status: string;
  rule: string | null;
  reason: string | null;
  channel: string;
  occurred_at: string;
};

function title(r: HistoryRow): string {
  const who = r.counterparty?.name;
  switch (r.type) {
    case "send":
      return r.direction === "out" ? `Sent to ${who ?? "a wallet"}` : `Received from ${who ?? "a wallet"}`;
    case "merchant_pay":
      return r.direction === "out" ? `Paid ${who ?? "a shop"}` : `Payment from ${who ?? "a customer"}`;
    case "cash_out":
      return r.direction === "out" ? `Cash-out at ${who ?? "an agent"}` : `Cash-out by ${who ?? "a customer"}`;
    case "settlement":
      // A shop moving its own takings (MU- → MS-): the row's effect is the fee.
      return `Settled ${tk(r.amount)} of takings`;
    case "cash_in":
      return r.direction === "in" ? `Cash-in at ${who ?? "an agent"}` : `Cash-in to ${who ?? "a customer"}`;
    case "checkout":
      // A Store or Bazar order; paid from this wallet only when HatPay was chosen at checkout.
      return r.direction === "out" ? `Shop order${who ? `, ${who}` : ", Hatbazar Store"}` : txnType(r.type);
    case "refund":
      return r.direction === "in" ? "Shop order refunded" : txnType(r.type);
    default:
      return who ? `${txnType(r.type)}, ${who}` : txnType(r.type);
  }
}

/** Icon dot, title, time + id, signed amount; held/refused rows carry a badge (DESIGN.md §3). */
export function ActivityRow({ row, href }: { row: HistoryRow; href?: string }) {
  const held = row.status === "held";
  const failed = row.status === "failed";
  // Store / Bazar orders paid on Test MFS or cash on delivery do not touch this wallet (effect 0);
  // a HatPay checkout or its refund does.
  const outside = !held && !failed && row.effect_on_balance === 0;
  // Icons as in the design (W3): cash-in ↓ into a tray, send ✈, pay a shop QR, cash-out ↑ out of a tray.
  const Icon = held
    ? Hourglass
    : failed
      ? Ban
      : row.type === "cash_in"
        ? ArrowDownToLine
        : row.type === "cash_out"
          ? ArrowUpFromLine
          : row.type === "send" && row.direction === "out"
            ? Send
            : row.type === "merchant_pay"
              ? QrCode
              : row.direction === "in"
                ? ArrowDownLeft
                : ArrowUpRight;
  const link = href ?? `/txn/${row.txn_id}`;

  return (
    <li className="flex items-center gap-3 border-b border-line-soft py-[11px] last:border-b-0">
      <span
        aria-hidden
        className={cn(
          "flex size-[38px] shrink-0 items-center justify-center rounded-full",
          held ? "bg-hold-wash text-hold" : failed ? "bg-chili-wash text-chili" : row.direction === "in" ? "bg-leaf-wash text-leaf" : "bg-paper text-ink-2",
        )}
      >
        <Icon size={18} strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={link} className="block truncate text-[15px] font-semibold leading-tight text-ink no-underline hover:underline">
          {title(row)}
        </Link>
        <span className="text-xs text-ink-3">
          {dateTime(row.occurred_at)} · <span className="stretch-semi tracking-[0.04em]">{row.txn_id}</span>
          {row.rule && (
            <>
              {" "}
              · <RuleName>{row.rule}</RuleName>
            </>
          )}
        </span>
      </div>
      <div className="text-right">
        <span className={cn("stretch-semi block text-base font-semibold", row.effect_on_balance > 0 && "text-leaf", (held || failed || outside) && "text-ink-3")}>
          {/* Held, refused or paid outside the wallet: the balance did not change, so show the amount, not an effect. */}
          {held || failed || outside ? tk(row.amount) : signedTk(row.effect_on_balance)}
        </span>
        {(held || failed) && <TxnStatusBadge status={row.status} />}
        {outside && <span className="block text-[11px] text-ink-3">Wallet unchanged</span>}
        {!held && !failed && !outside && row.fee > 0 && row.direction === "out" && <span className="block text-[11px] text-ink-3">incl. fee {tk(row.fee)}</span>}
      </div>
    </li>
  );
}
