# Data dictionary and dashboard: Hatbazar Pay by QR

Owner: data and analytics lead.

## Export: `transactions.csv`

The whole site writes one file with the shared columns in `../STACK.md`. Group 2's dashboard filters `product_line = merchant`; its rows use `merchant_code`.

| Column | Type | Allowed values | Blank? | Used for |
|---|---|---|---|---|
| `txn_id` | text(8) | A–Z, 2–9, no 0/O/1/I | no | Trace |
| `occurred_at` | datetime | ISO 8601 `+06:00` | no | Volume by day |
| `product_line` | text | `wallet`, `merchant` | no | Separate QR business from wallet basics |
| `city` | text | Dhaka … Mymensingh | no | Split by city |
| `channel` | text | `qr`, `app`, `web`, `agent` | no | Split by channel |
| `method` | text | `mfs` | no | Success rate by method |
| `txn_type` | text | `merchant_pay`, `settlement`, `send`, `cash_in`, `cash_out` | no | Funnel, mix |
| `amount_tk` | integer | ≥ 1 | no | Volume |
| `fee_tk` | integer | ≥ 0 | no | Fee revenue (settlement fee lands here) |
| `status` | text | `success`, `failed`, `held` | no | Success rate, held count |
| `rule_name` | text | `daily_send_limit`, `velocity`, `cashout_after_cashin` | yes | Held or blocked by rule |
| `merchant_code` | text | `M-…` on `merchant_pay` and `settlement` rows | yes | Takings per shop (a shop code is a business id, not personal data) |
| `delivery_tk` | integer | 0 on these rows | no | Shared shape |
| `order_id`, `order_status` | text | blank on these rows | yes | Shared shape |

Never in the file: customer names, phone numbers, device ids, PIN, code, NID.

## Seed script

- 300+ rows, 21 days, 4 shops in 4 cities, customers in 3+ cities.
- Daily settlement for most shops most evenings (some skipped, so unsettled balances vary).
- At least three `velocity` bursts at shops; two `daily_send_limit` refusals; one `cashout_after_cashin`.

## Dashboard

**Top four:** transactions, payment success rate, fee revenue, held by fraud rules.

| # | View | Chart | Notes |
|---|---|---|---|
| 1 | Funnel: started → not refused → success → held (QR payments) | Horizontal bar | filter `txn_type = merchant_pay` |
| 2 | Success rate by method / by `txn_type` | Bar | |
| 3 | Volume by day (QR takings) | Time series | `SUM(amount_tk)` where merchant_pay success |
| 4 | Fee revenue by product | Bar | settlement fee vs send and cash-out fees |
| 5 | Split by city and by channel | Bars | add "takings by shop" using `merchant_code` |
| 6 | Held or blocked, by rule | Bar | `velocity` should dominate |

Extra (useful for the memo): average ticket size per shop, and share of days each shop settled.
