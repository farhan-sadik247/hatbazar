import type { ReactNode } from "react";
import { cn } from "@/frontend/lib/cn";
import { orderStatus } from "@/frontend/lib/format";

type Tone = "ok" | "no" | "hold" | "info" | "plain";

const TONE: Record<Tone, string> = {
  ok: "bg-leaf-wash text-leaf",
  no: "bg-chili-wash text-chili",
  hold: "bg-hold-wash text-hold",
  info: "bg-neel-wash text-neel-deep",
  plain: "bg-paper text-ink-2",
};

/** Always a word, never colour alone. */
export function Badge({ tone = "info", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", TONE[tone], className)}>{children}</span>;
}

/** Transaction status from the API: success / held / failed. */
export function TxnStatusBadge({ status }: { status: string }) {
  if (status === "success") return <Badge tone="ok">Posted</Badge>;
  if (status === "held") return <Badge tone="hold">Held</Badge>;
  if (status === "failed") return <Badge tone="no">Refused</Badge>;
  return <Badge tone="plain">{status}</Badge>;
}

const ORDER_TONE: Record<string, Tone> = {
  pending_payment: "hold",
  held: "hold",
  placed: "info",
  paid: "ok",
  packed: "info",
  out_for_delivery: "info",
  delivered: "ok",
  cancelled: "no",
  refunded: "plain",
};

export function OrderStatusBadge({ status }: { status: string }) {
  return <Badge tone={ORDER_TONE[status] ?? "plain"}>{orderStatus(status)}</Badge>;
}

/** A fraud or shop rule's name, e.g. velocity. */
export function RuleName({ children }: { children: ReactNode }) {
  return <code className="stretch-semi font-sans font-semibold text-hold">{children}</code>;
}
