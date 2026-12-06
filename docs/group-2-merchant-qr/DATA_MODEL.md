# Data model: HatPay QR

Owner: back end. Approved by the PM before screens are built. Core tables and `post_transaction()` are in `../STACK.md`.

## Roles

`customer`, `agent`, `merchant`, `admin` (same meanings as Group 1; merchants also run settlement).

## Ledger accounts

| Code | Kind | Owner | May go negative |
|---|---|---|---|
| `W-<wallet_id>` | `customer_wallet` | each customer | no |
| `A-<wallet_id>` | `agent_float` | each agent | no |
| `MU-<wallet_id>` | `merchant_unsettled` | each shop: today's takings not yet settled | no |
| `MS-<wallet_id>` | `merchant_settled` | each shop: settled balance | no |
| `SYS-FEE` | `fee_income` | Hatbazar | no |
| `SYS-ISSUE` | `issuance` | test e-money for agent floats | **yes** |

## No extra table

A shop is a row in the core `users` table with role `merchant`: its trading name is `users.name`, its city is `users.city`, and its shop code is `M-` + its wallet id (`M-01911000001`), worked out in code, not stored. Its money is its two ledger accounts, `MU-<wallet_id>` and `MS-<wallet_id>`. The last settlement is read from `transactions` (`txn_type = 'settlement'`). Group 2's only migration, `g2_settlement.sql`, adds the function `settle_merchant()`.

## Transaction types

| `txn_type` | `product_line` | From → to | Channel |
|---|---|---|---|
| `cash_in` | wallet | agent → customer | agent |
| `send` | wallet | customer → customer | app / web |
| `cash_out` | wallet | customer → agent | agent |
| `merchant_pay` | merchant | customer → merchant | qr |
| `settlement` | merchant | merchant → merchant (unsettled → settled) | web |

## Postings

**Pay a shop by QR, Tk 120 (fee Tk 0)**

| Account | Debit | Credit |
|---|---|---|
| Customer `W-01711000001` | 120 | |
| Tong Cha Corner unsettled `MU-01911000001` | | 120 |
| **Total** | **120** | **120** |

**End-of-day settlement: Tk 3,460 unsettled, fee 1% = Tk 35**

| Account | Debit | Credit |
|---|---|---|
| Unsettled `MU-01911000001` | 3,460 | |
| Settled `MS-01911000001` | | 3,425 |
| Fee income `SYS-FEE` | | 35 |
| **Total** | **3,460** | **3,460** |

Fee rounding: `round(amount × 1%)` to whole taka. A settlement with Tk 0 unsettled is refused ("No unsettled takings").

Send, cash-in and cash-out postings are exactly as in `../group-1-wallet/DATA_MODEL.md`.

## Settlement rules

- Runs when the merchant presses "Settle now", or for all shops from the ops desk / a scheduled route at 21:30.
- One settlement transaction per run; it settles the whole `MU-` balance at that moment.
- Writes audit `settlement_posted` with amount and fee.
- Payments arriving after the run wait for the next settlement.

## Status values

`success`, `failed`, `held` as in Group 1. Held merchant payments do not reach `MU-` until released, so they never appear in takings or settlement.

## Reconciliation (PDF pages 3–5)

1. Trial balance: total debits = total credits.
2. For each shop: `MU` balance = successful `merchant_pay` to the shop since its last settlement.
3. For each shop: `MS` balance = sum of (`amount − fee`) over its settlements.
4. `SYS-FEE` balance = sum of `fee_tk` over successful rows in the export.

## Seed accounts

12 customers (`01711000001`–`012`), 5 agents, 4 merchants (`01911000001` Tong Cha Corner, Dhaka; `002` Pahartoli Fruit Stall, Chattogram; `003` Bandar Bazar Pharmacy, Sylhet; `004` Boi Bari Book Corner, Khulna), 1 ops desk. PIN 1234.
