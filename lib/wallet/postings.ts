// Ledger entries and transaction fields for each wallet payment. Pure: no database, unit-tested.
import { C, D, type Entry } from "../core/ledger-rules";
import type { PaymentType } from "./fees";

export type Party = { id: string; wallet_id: string; role: string; city: string; name: string };

/** Who must be signed in, and who the counterparty must be, for each payment type. */
export const ROLES: Record<PaymentType, { payer: string; counterparty: string; noun: string; example: string }> = {
  send: { payer: "customer", counterparty: "customer", noun: "wallet", example: "01711000002" },
  cash_out: { payer: "customer", counterparty: "agent", noun: "agent", example: "A-01811000001" },
  merchant_pay: { payer: "customer", counterparty: "merchant", noun: "shop", example: "M-01911000001" },
  cash_in: { payer: "agent", counterparty: "customer", noun: "customer wallet", example: "01711000001" },
};

/**
 * What the confirm screen shows about the other person: enough to check you are paying the
 * right one, not enough to build a directory. "Tanvir Hasan" -> "Tanvir H.".
 * Shops and agents keep their full trading name (it is on their sign anyway).
 */
export function displayName(name: string, role: string): string {
  if (role === "merchant" || role === "agent") return name;
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** "01711000002", "M-01911000001" or "A-01811000001" → "01711000002"; null if not a wallet id. */
export function parseCounterparty(raw: string): string | null {
  const id = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/^[MA]-/, "");
  return /^01[3-9]\d{8}$/.test(id) ? id : null;
}

export function mainAccount(p: { role: string; wallet_id: string }): string {
  const prefix: Record<string, string> = { customer: "W-", agent: "A-", merchant: "MU-", seller: "S-" };
  return (prefix[p.role] ?? "X-") + p.wallet_id;
}

/** Ledger entries. Debits always equal credits. */
export function entriesFor(type: PaymentType, payer: Party, to: Party, amount: number, fee: number): Entry[] {
  switch (type) {
    case "send": // sender pays amount + fee; receiver gets amount; fee to Hatbazar
      return [D(mainAccount(payer), amount + fee), C(mainAccount(to), amount), C("SYS-FEE", fee)];
    case "cash_out": // customer pays amount + fee; agent's float gets amount (agent hands over cash)
      return [D(mainAccount(payer), amount + fee), C(mainAccount(to), amount), C("SYS-FEE", fee)];
    case "merchant_pay": // customer pays; shop's unsettled takings get it (settled by Group 2)
      return [D(mainAccount(payer), amount), C(mainAccount(to), amount)];
    case "cash_in": // agent's float pays; customer's wallet gets it (customer handed cash to the agent)
      return [D(mainAccount(payer), amount), C(mainAccount(to), amount)];
  }
}

/** Shop payments are qr, agent visits are agent, sends keep the client's channel (app or web). */
export function channelFor(type: PaymentType, requestedChannel: "app" | "web"): "app" | "web" | "qr" | "agent" {
  if (type === "merchant_pay") return "qr";
  if (type === "send") return requestedChannel;
  return "agent";
}

/** Export fields for the transactions row. */
export function txnFields(type: PaymentType, payer: Party, to: Party, requestedChannel: "app" | "web") {
  const productLine = type === "merchant_pay" ? ("merchant" as const) : ("wallet" as const);
  const channel = channelFor(type, requestedChannel);
  const city = type === "cash_in" ? to.city : payer.city; // the customer's city
  return {
    product_line: productLine,
    channel,
    city,
    merchant_code: type === "merchant_pay" ? `M-${to.wallet_id}` : null,
  };
}
