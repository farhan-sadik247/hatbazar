# Data dictionary and dashboards: Store (G3) and Bazar (G4)

Owners: the two data leads. The whole site writes one export file (shared columns in `../STACK.md`); each group builds its own Looker Studio dashboard filtered by `product_line`.

## Export: `transactions.csv`

| Column | Type | Allowed values | Blank? | Used for |
|---|---|---|---|---|
| `txn_id` | text(8) | A–Z, 2–9, no 0/O/1/I | no | Trace |
| `occurred_at` | datetime | ISO 8601 `+06:00` | no | Volume by day |
| `product_line` | text | `shop` (G3), `market` (G4) | no | **Filter each group's dashboard** |
| `city` | text | Delivery city: Dhaka … Mymensingh | no | Split by city |
| `channel` | text | `app`, `web` | no | Split by channel |
| `method` | text | `mfs`, `cod` | no | Success rate by method |
| `txn_type` | text | `checkout`, `cod_collected`, `escrow_release`, `refund` | no | Funnel, mix |
| `amount_tk` | integer | ≥ 1 | no | Volume |
| `fee_tk` | integer | ≥ 0; negative only on `refund` | no | Fee revenue: COD handling (G3), commission + COD (G4) |
| `delivery_tk` | integer | ≥ 0, on `checkout` rows | no | Contribution after delivery cost |
| `status` | text | `success`, `failed`, `held` | no | Success rate, held count |
| `rule_name` | text | `amount_mismatch`, `checkout_velocity`, `high_cod` | yes | Held or blocked by rule |
| `merchant_code` | text | blank on Store and Bazar rows | yes | Shared shape (Group 2) |
| `order_id` | integer | 50001 and up | no | Payments-match-orders reconciliation |
| `order_status` | text | `pending_payment` … `cancelled` (current) | no | Paid and delivered stages of the funnel |

Never in the file: names, phone numbers, addresses, device ids, PIN, code, NID, card numbers.

How fee is counted: the order's fee sits on its `checkout` row; `cod_collected` and `escrow_release` rows carry `fee_tk = 0`; a refund carries the negative. So `SUM(fee_tk)` over successful rows is fee revenue.

## Seed script

- 300+ rows **per product line is ideal**; at minimum 300 rows in the file with both lines well represented.
- 21 days, 3+ delivery cities, `app` and `web` channels, both methods.
- Some declines and retries, two `amount_mismatch`, one `checkout_velocity`, two `high_cod` (one released, one still held), a few refunds; orders progress over the following days so `delivered` is common but not universal.

## Dashboards (one per group)

**Top four:** transactions, payment success rate, fee revenue (or contribution), held by fraud rules.

| # | View | Group 3 (Store) | Group 4 (Bazar) |
|---|---|---|---|
| 1 | Funnel | Orders created → pay attempts → paid → delivered | Same, plus "escrow released" |
| 2 | Success rate by method | `mfs` vs `cod` | `mfs` vs `cod` |
| 3 | Volume by day | `SUM(amount_tk)` of successful checkouts | Same |
| 4 | Fee revenue or contribution | COD fees; contribution after delivery cost (`delivery_tk` − courier cost) | Commission by seller category; delivery income |
| 5 | Split by city and channel | Delivery city, app vs web | Delivery city, app vs web |
| 6 | Held or blocked, by rule | `amount_mismatch`, `checkout_velocity`, `high_cod` | Same |

Looker Studio calculated field for contribution (G3 example): `fee_tk + delivery_tk - 70` per delivered Dhaka order (courier cost from `PRODUCT.md`).
