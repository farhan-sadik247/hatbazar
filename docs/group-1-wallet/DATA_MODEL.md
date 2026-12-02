# Data model: HatPay

Owner: back end. Approved by the PM before any screen is built (build step 1). Core tables, `post_transaction()` and triggers are in `../STACK.md`; this file lists what is specific to the wallet.

## Roles

| Role | Can |
|---|---|
| `customer` | Send, pay a shop, cash out, see own history |
| `agent` | Cash in for a customer, see own float and history |
| `merchant` | Receive shop payments; settlement is Group 2's product |
| `admin` | Ops desk: holds, transactions, audit, KYC view, export |

## Ledger accounts

A balance is `SUM(credit) - SUM(debit)`. There is no balance column.

| Code | Kind | Owner | May go negative |
|---|---|---|---|
| `W-<wallet_id>` | `customer_wallet` | each customer | no |
| `A-<wallet_id>` | `agent_float` | each agent (e-money float) | no |
| `MU-<wallet_id>` | `merchant_unsettled` | each shop (owned by Group 2; settled into `MS-`) | no |
| `SYS-FEE` | `fee_income` | Hatbazar | no |
| `SYS-ISSUE` | `issuance` | test e-money issued to agents | **yes** |

## Transaction types

| `txn_type` | `product_line` | From → to | Channel |
|---|---|---|---|
| `float_issue` | wallet | system → agent (set-up only, not exported) | agent |
| `cash_in` | wallet | agent → customer | agent |
| `send` | wallet | customer → customer | app / web |
| `merchant_pay` | merchant | customer → merchant (flow built by Group 2) | qr |
| `cash_out` | wallet | customer → agent | agent |

## Postings (debits always equal credits)

**Opening float** (seed only): debit `SYS-ISSUE` 5,00,000 · credit `A-01811000001` 5,00,000.

**Cash-in Tk 2,000 at an agent** (fee Tk 0)

| Account | Debit | Credit |
|---|---|---|
| Agent float `A-01811000001` | 2,000 | |
| Customer `W-01711000001` | | 2,000 |
| **Total** | **2,000** | **2,000** |

**Send Tk 500, fee Tk 5**

| Account | Debit | Credit |
|---|---|---|
| Sender `W-01711000001` | 505 | |
| Receiver `W-01711000005` | | 500 |
| Fee income `SYS-FEE` | | 5 |
| **Total** | **505** | **505** |

**Pay a shop Tk 120** (fee Tk 0)

| Account | Debit | Credit |
|---|---|---|
| Customer `W-01711000001` | 120 | |
| Shop takings `MU-01911000001` | | 120 |

**Cash-out Tk 1,000, fee 1% min Tk 10 = Tk 10**

| Account | Debit | Credit |
|---|---|---|
| Customer `W-01711000001` | 1,010 | |
| Agent float `A-01811000001` | | 1,000 |
| Fee income `SYS-FEE` | | 10 |
| **Total** | **1,010** | **1,010** |

**Held payment:** no ledger lines. The entries are stored in `transactions.pending`; release posts them through `post_transaction()` with the same transaction id; reject posts nothing.

**Store and Bazar checkout paid from the wallet (Groups 3 + 4, `docs/PLAN.md` D10).** A customer may also pay a Store or Bazar order from `W-`: a `checkout` transaction (`product_line` `shop` or `market`, `method` `hatpay`) debits `W-<buyer>` the order total and credits `SHOP-REV` + `SHOP-DLV` or `ESCROW`; its refund credits `W-<buyer>` back. These are posted by Groups 3 + 4's `pay_order_hatpay()` and `refund_order()`, not by `wallet_payment()`. They take the same per-wallet lock, so the balance is never spent twice, and the PIN is checked with the same limits. They appear in the customer's `GET /api/v1/history`. The wallet rules (`velocity`, `amount_spike`) do not count them.

## Status values

| Status | Meaning | Ledger |
|---|---|---|
| `success` | Posted | Entries exist |
| `failed` | Refused by a rule (`rule_name` set) or by balance (`reason` set) | None |
| `held` | Waiting for ops review (`rule_name` set) | None until released |

A released hold becomes `success` and keeps its `rule_name`; a rejected hold becomes `failed` and keeps it.

## Reconciliation (for the PDF, pages 3–5)

1. Trial balance: total debits = total credits across `ledger_entries`.
2. For every customer: wallet balance from the ledger = cash-in + received − sent − fees − shop payments − cash-out (from `transactions` with status `success`).
3. `SYS-FEE` balance = sum of `fee` over successful rows in the export.
4. Agent float = opening float − cash-in + cash-out.

The ops overview shows check 1 live; the data lead writes a SQL query for 2–4 and pastes the result in the PDF.

## Test accounts created by the seed

24 customers (`01711000001`–`024`, one basic tier: `01711000004`), 5 agents (`01811000001`–`005`: Mirpur, Agrabad, Zindabazar, Sonadanga, Shaheb Bazar), 4 merchants (`01911000001`–`004`), 1 ops desk (`01511000001`). All PINs 1234, all names and NIDs invented.
