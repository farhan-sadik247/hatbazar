// Display helpers for screens. Pure functions only: they format what the server returned,
// they never compute a fee, total or balance (AGENTS.md rule 1).

const TK = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Whole taka in the Bangladeshi grouping: 125000 → "Tk 1,25,000". */
export function tk(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "Tk –";
  const sign = amount < 0 ? "−" : "";
  return `${sign}Tk ${TK.format(Math.abs(amount))}`;
}

/** A signed amount for activity rows: +Tk 500 / −Tk 505. Zero has no sign. */
export function signedTk(amount: number): string {
  if (amount === 0) return tk(0);
  return amount > 0 ? `+${tk(amount)}` : tk(amount);
}

/** "Fee: Free" when zero, as the design asks. */
export function feeText(fee: number | null | undefined): string {
  return fee === 0 ? "Free" : tk(fee);
}

const ZONE = "Asia/Dhaka";
const DATE_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric" });
const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hour12: false });

/** "29 Nov, 10:02" in Bangladesh time. */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  return DATE_TIME.format(new Date(iso)).replace(" at ", ", ");
}

/** "29 Nov 2026". */
export function date(iso: string | null | undefined): string {
  return iso ? DATE.format(new Date(iso)) : "–";
}

/** "10:02". */
export function time(iso: string | null | undefined): string {
  return iso ? TIME.format(new Date(iso)) : "–";
}

/** 01711000001 → "017 1100 0001" for reading aloud; anything else unchanged. */
export function walletId(id: string | null | undefined): string {
  if (!id) return "–";
  return /^\d{11}$/.test(id) ? `${id.slice(0, 3)} ${id.slice(3, 7)} ${id.slice(7)}` : id;
}

const TYPE_LABEL: Record<string, string> = {
  send: "Send money",
  merchant_pay: "Pay a shop",
  cash_out: "Cash-out",
  cash_in: "Cash-in",
  float_issue: "Agent float",
  settlement: "Settlement",
  checkout: "Checkout",
  refund: "Refund",
  escrow_release: "Escrow release",
  delivery: "Delivery",
  cod_collected: "Cash on delivery collected",
};

/** Transaction type → words. Unknown types are humanised ("cod_fee" → "Cod fee"). */
export function txnType(type: string | null | undefined): string {
  if (!type) return "–";
  return TYPE_LABEL[type] ?? humanize(type);
}

const ORDER_STATUS: Record<string, string> = {
  pending_payment: "Waiting for payment",
  placed: "Placed",
  paid: "Paid",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
  held: "Held for review",
};

export function orderStatus(status: string | null | undefined): string {
  if (!status) return "–";
  return ORDER_STATUS[status] ?? humanize(status);
}

// Short forms that stay in capitals when a code is turned into words.
const ACRONYMS: Record<string, string> = { mfs: "MFS", cod: "COD", kyc: "KYC", otp: "OTP", pin: "PIN", qr: "QR", nid: "NID" };

/** "out_for_delivery" → "Out for delivery", "mfs_clearing" → "MFS clearing". */
export function humanize(s: string): string {
  const words = s
    .replace(/[_-]+/g, " ")
    .trim()
    .split(" ")
    .map((w) => ACRONYMS[w.toLowerCase()] ?? w)
    .join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Name to initials for an avatar: "Farzana Akter" → "FA". */
export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
