// The export: one CSV row per transaction for the whole site, plus its data dictionary.
// Takes the Supabase client as a parameter so the API route and `npm run export` share it.
// It reads ONLY the transactions table: never users' names or phone numbers, devices, PIN or
// code hashes, or the KYC vault.
import type { SupabaseClient } from "@supabase/supabase-js";

export const EXPORT_COLUMNS = [
  "txn_id",
  "occurred_at",
  "product_line",
  "city",
  "channel",
  "method",
  "txn_type",
  "amount_tk",
  "fee_tk",
  "delivery_tk",
  "status",
  "rule_name",
  "merchant_code",
  "order_id",
  "order_status",
] as const;

export type ExportRow = Record<(typeof EXPORT_COLUMNS)[number], string | number>;

/** Column, type, allowed values, blank?, used for (the dashboard view it feeds). */
export const DICTIONARY: [string, string, string, string, string][] = [
  ["txn_id", "text(8)", "A-Z and 2-9, without 0, O, 1, I", "no", "Trace one payment from the screen to the ledger to the dashboard"],
  ["occurred_at", "datetime", "ISO 8601 in Bangladesh time, e.g. 2026-11-29T18:04:00+06:00", "no", "Volume by day"],
  ["product_line", "text", "wallet (Group 1), merchant (Group 2), shop (Group 3), market (Group 4)", "no", "Filter each group's dashboard"],
  ["city", "text", "Dhaka, Chattogram, Sylhet, Khulna, Rajshahi, Barishal, Rangpur, Mymensingh", "no", "Split by city (the customer's city)"],
  ["channel", "text", "app, web, agent, qr", "no", "Split by channel"],
  ["method", "text", "mfs, cod, hatpay (hatpay: a Store or Bazar checkout paid from the buyer's HatPay wallet)", "no", "Success rate by method"],
  ["txn_type", "text", "send, cash_in, cash_out, merchant_pay (Groups 1-2); settlement (Group 2); checkout, cod_collected, escrow_release, refund (Groups 3-4)", "no", "Funnel and product mix"],
  ["amount_tk", "integer", ">= 1, whole taka", "no", "Volume"],
  ["fee_tk", "integer", ">= 0; negative only on a refund", "no", "Fee revenue = sum of fee_tk where status = success"],
  ["delivery_tk", "integer", ">= 0; set on Store and Bazar checkouts only", "no", "Contribution after delivery cost"],
  ["status", "text", "success, failed, held", "no", "Success rate and held count"],
  ["rule_name", "text", "daily_send_limit, monthly_send_limit, velocity, cashout_after_cashin, amount_spike (wallet); amount_mismatch, checkout_velocity, high_cod (shop)", "yes", "Held or blocked, by rule. Kept after a hold is released (status success) or rejected (status failed)"],
  ["merchant_code", "text", "M-<wallet id> on shop payments", "yes", "Takings per shop"],
  ["order_id", "integer", "50001 and up (Groups 3-4)", "yes", "Payments match orders"],
  ["order_status", "text", "pending_payment, placed, held, paid, packed, out_for_delivery, delivered, refunded, cancelled (Groups 3-4)", "yes", "Shop funnel: paid and delivered"],
];

/** A database timestamp as ISO 8601 in Bangladesh time (UTC+6, no daylight saving). */
export function dhakaIso(ts: string | Date): string {
  const t = new Date(new Date(ts).getTime() + 6 * 3600_000);
  return t.toISOString().slice(0, 19) + "+06:00";
}

function cell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: ExportRow[]): string {
  const lines = [EXPORT_COLUMNS.join(",")];
  for (const r of rows) lines.push(EXPORT_COLUMNS.map((c) => cell(r[c])).join(","));
  return lines.join("\n") + "\n";
}

export function dictionaryCsv(): string {
  return ["column,type,allowed,blank,used_for", ...DICTIONARY.map((d) => d.map(cell).join(","))].join("\n") + "\n";
}

export function dictionaryMarkdown(): string {
  return [
    "# Hatbazar export: data dictionary",
    "",
    "One row per transaction for the whole site (test money only). Each group filters on `product_line`.",
    "No name, phone number, device id, PIN, one-time code, NID or card number appears in the file.",
    "Set-up rows (agents' opening float) are left out.",
    "",
    "| Column | Type | Allowed | Blank? | Used for |",
    "|---|---|---|---|---|",
    ...DICTIONARY.map((d) => `| ${d.map((x) => x.replace(/\|/g, "\\|")).join(" | ")} |`),
    "",
  ].join("\n");
}

type TxnRow = {
  id: string;
  created_at: string;
  product_line: string;
  city: string;
  channel: string;
  method: string;
  txn_type: string;
  amount: number;
  fee: number;
  delivery: number;
  status: string;
  rule_name: string | null;
  merchant_code: string | null;
  order_id: number | null;
  order: { status: string } | null;
};

/** Every exportable transaction, oldest first. Reads in pages of 1,000 (the API's page size). */
export async function fetchExportRows(client: SupabaseClient): Promise<ExportRow[]> {
  const out: ExportRow[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from("transactions")
      .select(
        "id, created_at, product_line, city, channel, method, txn_type, amount, fee, delivery, status, rule_name, merchant_code, order_id, order:orders!transactions_order_fk(status)",
      )
      .neq("txn_type", "float_issue") // set-up, not a customer transaction
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1)
      .returns<TxnRow[]>();
    if (error) throw new Error(error.message);
    for (const t of data) {
      out.push({
        txn_id: t.id,
        occurred_at: dhakaIso(t.created_at),
        product_line: t.product_line,
        city: t.city,
        channel: t.channel,
        method: t.method,
        txn_type: t.txn_type,
        amount_tk: t.amount,
        fee_tk: t.fee,
        delivery_tk: t.delivery,
        status: t.status,
        rule_name: t.rule_name ?? "",
        merchant_code: t.merchant_code ?? "",
        order_id: t.order_id ?? "",
        order_status: t.order?.status ?? "", // the order's status now (Groups 3-4)
      });
    }
    if (data.length < PAGE) break;
  }
  return out;
}
