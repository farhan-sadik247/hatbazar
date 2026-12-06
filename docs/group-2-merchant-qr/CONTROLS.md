# Controls: HatPay QR

Owner: risk and QA lead. Pages 6–8 of the project PDF.

## 1. KYC vault boundary

Same as Group 1 (`../group-1-wallet/CONTROLS.md` §1). Merchants also register through mock e-KYC; their trading name and city live in `users` (role `merchant`), never their owner's NID, which stays a fingerprint in the KYC vault.

## 2. Three fraud rules

Wallet groups use the same three named rules (brief, "Wallets (Groups 1 and 2)"). Thresholds decided (D6, 2026-11-30):

| Rule | Applies to | Condition | Action | Audit line |
|---|---|---|---|---|
| `daily_send_limit` | send | Today's sends + this amount > Tk 25,000 (full) / Tk 5,000 (basic) | **Refuse** | `send_refused` |
| `velocity` | merchant pay, send, cash-out | 5+ payment attempts by one wallet in 10 minutes → the next is held | **Hold** | `hold_placed` |
| `cashout_after_cashin` | cash-out | > Tk 5,000, same day as a cash-in ≥ Tk 10,000, device first seen today | **Hold** | `hold_placed` |

Why `velocity` matters most here: a stolen phone at a market can drain a wallet through many small QR payments to an accomplice's shop. Held QR payments never reach the shop's takings.

Settlement control: settlement can only move money from a shop's own `MU-` to its own `MS-`; the posting is checked by `post_transaction()` like any other.

## 3. Audit log

Insert-only. Events: everything in Group 1, plus `settlement_posted`, `settlement_refused` (nothing to settle), `merchant_qr_viewed` (optional).

Sample line for the PDF:

| id | at | actor | action | txn_id | rule | detail |
|---|---|---|---|---|---|---|
| 1204 | 2026-11-17T18:10:00+06:00 | 01711000002 | hold_placed | G6TS2PKM | velocity | 6 payment attempts in the last 10 minutes (limit 5) |

## 4. Playbook: one held case (velocity at a shop)

Reproduce: customer `01711000002` pays `M-01911000002` Tk 40 six times within 10 minutes.

| Step | What happens | Who | Audit event |
|---|---|---|---|
| **Detect** | Sixth payment trips `velocity`; customer sees "Held for review" and the rule; the shop's takings do not change | Server | `merchant_pay_attempt` |
| **Contain** | Stored as `held` with entries in `pending`; nothing reaches `MU-` | Server | **`hold_placed`** |
| **Eradicate** | Ops reads the six attempts and the device list. Same shop, new device, round amounts → reject and ask the customer to reset the PIN at an agent. Also check whether that shop shows the pattern with other wallets | Ops desk | `hold_rejected` |
| **Recover** | Genuine (e.g. buying tea for a group): release; the payment posts and appears in takings | Ops desk | `hold_released` |
| **Lessons** | If many genuine small QR payments are held, consider a per-shop exemption or a higher limit for amounts under Tk 100 (memo topic) | Risk lead | — |

Only `admin` may release. Merchants cannot release holds on their own takings.

## 5. Test cases

All Group 1 tests (T1–T10), plus:

| # | Test | Expected |
|---|---|---|
| Q1 | Pay a shop Tk 120 | Confirm shows "Fee: Free"; `MU` +120; takings list updates |
| Q2 | Settle Tk 3,460 | `MU` −3,460, `MS` +3,425, `SYS-FEE` +35; debits = credits |
| Q3 | Settle with Tk 0 unsettled | Refused, nothing posts |
| Q4 | Held QR payment | Not in takings, not in settlement until released |
| Q5 | Unknown code `M-01999999999` | Error next to the field, nothing moves |
