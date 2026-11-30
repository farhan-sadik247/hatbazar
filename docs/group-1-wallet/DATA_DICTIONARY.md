# Data dictionary and dashboard: Hatbazar Wallet

Owner: data and analytics lead. Ships with the CSV (deliverable 5) and drives the Looker Studio dashboard (deliverable 6).

## Export: `transactions.csv`

The whole site writes **one** `transactions.csv` (columns listed in `../STACK.md`). Group 1's rows are `product_line = wallet`, plus `merchant_pay` rows (`product_line = merchant`) because paying a shop is a wallet must-have. Set-up `float_issue` rows are excluded. Produced by `npm run export` or Ops desk → Export → Write.

| Column | Type | Allowed values | Blank? | Used for |
|---|---|---|---|---|
| `txn_id` | text(8) | A–Z, 2–9, no 0/O/1/I | no | Trace screen → ledger → dashboard |
| `occurred_at` | datetime | ISO 8601 with `+06:00` | no | Volume by day |
| `product_line` | text | `wallet` (and `merchant` on shop payments) | no | Dashboard filter: `product_line = wallet OR txn_type = merchant_pay` |
| `city` | text | Dhaka, Chattogram, Sylhet, Khulna, Rajshahi, Barishal, Rangpur, Mymensingh | no | Split by city |
| `channel` | text | `app`, `web`, `agent`, `qr` | no | Split by channel |
| `method` | text | `mfs` | no | Success rate by method |
| `txn_type` | text | `send`, `cash_in`, `cash_out`, `merchant_pay` | no | Funnel, product mix |
| `amount_tk` | integer | ≥ 1 | no | Volume |
| `fee_tk` | integer | ≥ 0 | no | Fee revenue (sum where `status = success`) |
| `status` | text | `success`, `failed`, `held` | no | Success rate, held count |
| `rule_name` | text | `daily_send_limit`, `monthly_send_limit`, `velocity`, `cashout_after_cashin`, `amount_spike` | yes | Held or blocked by rule (kept after release/reject) |
| `delivery_tk` | integer | 0 for wallet rows | no | Shared shape (Store/Bazar) |
| `merchant_code` | text | `M-…` on shop payments, else blank | yes | Which shop was paid |
| `order_id`, `order_status` | text | blank for wallet rows | yes | Shared shape (Store/Bazar) |

Never in the file: names, phone numbers, device ids, PIN, code, NID.

## Seed script requirements (`scripts/seed.ts`)

- At least **300 rows** after seeding, topped up by live demo transactions.
- At least **14 dates** (the script replays 21 days), **3+ cities**, all four channels.
- Includes successes, refusals (limit and balance) and holds; each of the three rules fires at least twice.
- Fixed random seed: a reset recreates the same rows.

## Dashboard (Looker Studio, connected only to the export)

Data path: `/export/transactions.csv` → Google Sheet (`=IMPORTDATA(...)`) → Looker Studio data source.

**Four numbers at the top, visible without scrolling**

| KPI | Formula |
|---|---|
| Transactions | `COUNT(txn_id)` |
| Payment success rate | `COUNT(status = success) / COUNT(txn_id)` |
| Fee revenue | `SUM(fee_tk)` where `status = success` |
| Held by fraud rules | `COUNT(status = held)` (plus a note of released/rejected rule hits) |

**Six views**

| # | View | Chart | Fields |
|---|---|---|---|
| 1 | Funnel: started → confirmed (not refused) → success → held | Bar (horizontal) | counts by `status` |
| 2 | Success rate by method (and by `txn_type`) | Bar | `method`, `txn_type`, `status` |
| 3 | Volume by day | Time series | `occurred_at` (date), `SUM(amount_tk)` where success |
| 4 | Fee revenue by product | Bar | `txn_type`, `SUM(fee_tk)` |
| 5 | Split by city and by channel | Two bars or a table | `city`, `channel` |
| 6 | Held or blocked, by rule | Bar | `rule_name`, `status` |

Use Hatbazar colours: neel `#2B3BAA` for main series, haldi `#F2B10B` for holds. Title the dashboard "Hatbazar Wallet, test money".
