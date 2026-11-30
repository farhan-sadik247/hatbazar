# Controls: Hatbazar Wallet

Owner: risk and QA lead. Worth 15 marks. This file becomes pages 6–8 of the project PDF.

## 1. KYC vault boundary

| Store | May hold | Never holds |
|---|---|---|
| Profile (`users`) | Name, city, tier, masked id (`****-****-6789`), consent flag | Full NID, NID image, PIN, code |
| KYC vault (`kyc.kyc_checks`) | NID fingerprint (SHA-256), match result, sanction tick, check time | Anything used by the export or dashboard |
| Audit log (`audit_log`) | Who, what, when, which rule, transaction id | PIN, code, NID, card number |
| Export (`transactions.csv`) | City, channel, method, amounts, status, rule name | PIN, code, NID, names, phone numbers, device ids |

**How it is kept apart:** the vault is its own database schema, `kyc`, not a table next to the profile. The browser roles and the Data API cannot reach it; the server writes it only through `kyc_record()` (at registration) and reads it only through `kyc_list()` (ops KYC screen), which returns the match result but never the fingerprint. The export and the dashboard never call either.

Mock e-KYC: NID of 10, 13 or 17 digits. Ends in `00` → partial match, **basic** tier. Ends in `13` → sanction hit, refused (audit `kyc_refused`). Otherwise full match, **full** tier.

## 2. Fraud rules (the brief's three, plus a monthly send limit)

Thresholds are decided (D6, 2026-11-30); change them only through `lib/wallet/rules.ts` and this table.

| Rule | Applies to | Condition | Action | Audit line |
|---|---|---|---|---|
| `daily_send_limit` | send | Today's successful + held sends + this amount > Tk 25,000 (full) or Tk 5,000 (basic) | **Refuse.** Status `failed`, nothing posts | `send_refused`, rule `daily_send_limit` |
| `monthly_send_limit` | send | This calendar month's successful + held sends + this amount > Tk 3,00,000 (every tier) | **Refuse.** Status `failed`, nothing posts | `send_refused`, rule `monthly_send_limit` |
| `velocity` | send, merchant pay, cash-out | 5 or more payment attempts by this wallet in the last 10 minutes (any status) → the 6th is held | **Hold.** Status `held`, entries stored, balance unchanged | `hold_placed`, rule `velocity` |
| `cashout_after_cashin` | cash-out | Amount > Tk 5,000, and a cash-in ≥ Tk 10,000 to this wallet today, and the device was first seen today | **Hold** | `hold_placed`, rule `cashout_after_cashin` |
| `amount_spike` | send, merchant pay, cash-out | Amount ≥ Tk 5,000 and over 3× the wallet's average successful payment in the last 7 days (needs 3+ payments in those days) | **Hold** | `hold_placed`, rule `amount_spike` |

Rules run in that order; the first that fires decides. Balance is checked after the rules (insufficient balance → `failed`, `reason` set, no rule).

## 3. Audit log

Insert-only (database triggers refuse UPDATE and DELETE). Every line answers who, what, when and which rule, without opening a wallet.

Events: `wallet_opened`, `kyc_refused`, `login_pin_ok`, `login_pin_failed`, `login_otp_failed`, `login_ok`, `logout`, `pin_failed`, `<type>_attempt`, `<type>_posted`, `<type>_refused`, `hold_placed`, `hold_released`, `hold_rejected`, `export_written`.

Sample line (the one to put in the PDF):

| id | at | actor | action | txn_id | rule | detail |
|---|---|---|---|---|---|---|
| 861 | 2026-11-11T13:10:00+06:00 | 01711000007 | hold_placed | 5WB67KSW | velocity | 6 payment attempts in the last 10 minutes (limit 5) |

## 4. Playbook: one held case (velocity)

Reproduce: sign in as `01711000007`, pay `M-01911000001` Tk 40 six times within 10 minutes.

| Step | What happens | Who | Audit event |
|---|---|---|---|
| **Detect** | `velocity` fires on the 6th attempt. Customer sees "Held for review", the rule name, and that the balance did not change | Server | `merchant_pay_attempt` |
| **Contain** | Row stored as `held` with its entries in `pending`; nothing posts | Server | **`hold_placed`** |
| **Eradicate** | Ops opens the row, reads its audit lines and the wallet's device list. If it looks like a stolen phone: reject, and the customer resets the PIN at an agent with ID | Ops desk | `hold_rejected` |
| **Recover** | If genuine (e.g. a busy tea-stall morning): release; stored entries post | Ops desk | `hold_released` |
| **Lessons** | Count velocity holds per week on the dashboard. If most are released as genuine, raise the threshold or exclude small QR payments; record the change in `MEMO.md` | Risk lead | — |

Who may release: only the `admin` role (ops desk). Nobody releases holds during another group's presentation.

## 5. Test cases

| # | Test | Expected |
|---|---|---|
| T1 | Send Tk 15,000 then Tk 12,000 the same day (full tier) | Second refused, `daily_send_limit`, ledger unchanged |
| T2 | Basic tier sends Tk 3,000 then Tk 2,500 | Second refused |
| T3 | 6 merchant payments in 10 minutes | 6th held, `hold_placed` written |
| T4 | 5 payments in 10 minutes | None held |
| T5 | Cash-in Tk 15,000, new device, cash-out Tk 9,000 same day | Held, `cashout_after_cashin` |
| T6 | Same but old device | Posts |
| T6b | Three Tk 500 payments, then send Tk 6,000 (same week) | Held, `amount_spike` |
| T6c | Only two earlier payments, or exactly 3× the average, or under Tk 5,000 | Posts |
| T7 | Cash-out more than the balance | Refused, "Not enough balance", ledger unchanged |
| T8 | Release a held send | Entries post, debits = credits, status success, rule kept |
| T9 | Try `UPDATE audit_log` / `DELETE FROM ledger_entries` | Database error |
| T10 | Search the DB, logs and CSV for "1234" and for the last code shown | Not found |
