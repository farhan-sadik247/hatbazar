# Server API: HatPay

Owner: back end. All money logic runs on the server; the browser never calls Supabase. The backend is a JSON API under `/api/v1` (Route Handlers in `app/(backend)/api/v1/`, logic in `backend/lib/`). There are no Server Actions.

This file lists the endpoints the HatPay screens use. The exact request and response bodies, every error code and the limits are in [`docs/API.md`](../API.md) (Conventions, Step 1, Step 3, Step 4). The screen-by-screen contract (inputs, server rules, what each screen shows) is [`docs/productisation.md` §15.1 and §15.2](../productisation.md). Try every call with the Postman collection (`backend/postman/hatbazar.postman_collection.json`, folders 1, 3 and 4).

## Conventions (all endpoints)

| Thing | Rule |
|---|---|
| Body | JSON with `Content-Type: application/json` |
| Session | httpOnly cookie `hb_session`, sent automatically (screens use `api()` in `frontend/lib/api.ts`) |
| Money | Whole taka, integers (Tk 1 to Tk 10,00,000 for a payment) |
| Errors | `{ "error": { "code", "message", "fields": { "<field>": "<what to fix>" } } }`: show `message` at the top, each `fields` entry under its input |
| Status | `201` done · `202` held for review · `422` refused or invalid · `401` sign in / wrong PIN · `403` wrong role · `404` not found or not yours · `409` changed meanwhile · `410` expired · `429` too many tries |

## Sign-in and register (core, used by every group)

| Method and path | Body | Returns |
|---|---|---|
| `POST /api/v1/auth/register` | `wallet_id`, `name`, `city`, `nid`, `pin`, `pin_confirm`, `consent` | `201 { user }` with `tier` (`full` / `basic`) and `masked_id`; `422` with every field error at once; `422 kyc_refused` |
| `POST /api/v1/auth/login` | `wallet_id`, `pin` | `200 { status: "otp_required", expires_in, mock_sms: { otp } }`; `401 invalid_credentials`; `429 too_many_attempts` |
| `POST /api/v1/auth/verify-otp` | `otp` (6 digits) | `200 { status: "signed_in", user }`; `401 otp_invalid` / `otp_expired` |
| `POST /api/v1/auth/resend-otp` | — | A new code (3 codes per sign-in); `429 too_many_codes` |
| `POST /api/v1/auth/logout` | — | Signed out |
| `GET /api/v1/me` | — | `{ user: { wallet_id, name, role, city, tier, masked_id } }`; `401` if signed out. Never the NID |

The screens for these (`/login`, `/register`) are already on `main`. After sign-in a customer goes to `/wallet` and an agent to `/agent`.

## Payments: quote, then confirm

Every payment is two calls, so the fee and total are seen before the PIN.

| `type` | Who signs in | `to` | Fee (D1) |
|---|---|---|---|
| `send` | customer | wallet id, e.g. `01711000002` | Tk 5 flat |
| `cash_out` | customer | agent code, e.g. `A-01811000001` (or the agent's wallet id) | 1%, minimum Tk 10 |
| `merchant_pay` | customer | shop code, e.g. `M-01911000001` | Free |
| `cash_in` | agent | customer wallet id | Free |

### `POST /api/v1/payments/quote`

Body `{ "type": "send", "to": "01711000002", "amount": 500 }`. Nothing moves; the quote lasts 5 minutes.

`201`:

```json
{
  "quote_id": "6f0c…", "type": "send",
  "to": { "wallet_id": "01711000002", "name": "Tanvir H." },
  "amount": 500, "fee": 5, "fee_rule": "Tk 5 flat", "total": 505,
  "balance_before": 5000, "balance_after": 4495, "enough_balance": true,
  "expires_in": 300
}
```

For an agent's `cash_in`, `balance_before` and `balance_after` are the agent's float. Customers' names come back shortened ("Tanvir H."); shops and agents show their trading name.

Errors: `403` wrong role for this type · `422` unknown counterparty, paying yourself, bad amount (`fields.to`, `fields.amount`) · `429 too_many_quotes` (30 quotes in 10 minutes).

### `POST /api/v1/payments/confirm`

Body `{ "quote_id": "6f0c…", "pin": "1234" }`. Uses the quote exactly once.

| Status | Meaning | Screen does |
|---|---|---|
| `201` | Posted: `{ txn_id, status: "success", type, amount, fee, total, to, balance }` | Go to `/txn/<txn_id>?result=1` |
| `202` | Held for review: same body, `status: "held"`, `rule` | Go to `/txn/<txn_id>?result=1` (shows the rule and "your balance has not changed") |
| `422` | Refused and recorded, nothing moved: same body, `status: "failed"`, `reason`, `rule` for a limit; `error.code` e.g. `insufficient_balance`, `daily_send_limit` | The `txn_id` is in the body: go to `/txn/<txn_id>?result=1` |
| `401 wrong_pin` | PIN wrong; 3 wrong PINs cancel the quote | Show the message, clear the PIN |
| `404 quote_not_found` · `409 quote_used` / `quote_cancelled` · `410 quote_expired` | Quote problem | Start again at the details step |

Channel: `send` is `app` or `web` (header `X-Channel: app` or the `hb_channel` cookie set by the installed app); shop payments are `qr`; cash-in and cash-out are `agent`.

### What happens inside confirm

1. Quote checks, then the PIN (shared wrong-PIN limits), then the quote is claimed once.
2. The mock payment service (`backend/lib/core/mock-mfs.ts`, called in-process like an outside provider) returns a reference and the amount; it must equal the quote.
3. `wallet_payment()` in the database writes the `<type>_attempt` audit line, runs the fraud rules under a per-wallet lock, and in the same step posts the entries (`<type>_posted`), holds them (`hold_placed` with the rule) or records a refusal (`<type>_refused`).

### Fraud rules (Step 4 in `docs/API.md`; thresholds in `backend/lib/wallet/rules.ts`)

| Rule | Applies to | Fires when | Result |
|---|---|---|---|
| `daily_send_limit` | send | Today's sends + this one > Tk 25,000 (full tier) or Tk 5,000 (basic tier) | Refused, `422` |
| `monthly_send_limit` | send | This month's sends + this one > Tk 3,00,000 | Refused, `422` |
| `velocity` | send, merchant pay, cash-out | 5 attempts by this wallet in the last 10 minutes: the next is held | Held, `202` |
| `cashout_after_cashin` | cash-out | Amount > Tk 5,000, a cash-in of Tk 10,000 or more today, device first seen today | Held, `202` |
| `amount_spike` | send, merchant pay, cash-out | Tk 5,000 or more and over 3× the wallet's 7-day average (3 or more payments) | Held, `202` |

Agent cash-in is not checked. If no rule fires and a balance would go below zero, the payment is refused with `422 insufficient_balance`.

## Reading

| Method and path | Who | Returns |
|---|---|---|
| `GET /api/v1/balance` | any role with an account | `{ wallet_id, role, accounts: [{ code, balance }], balance, source }`, read from the ledger (`W-` customer, `A-` agent float). The ops desk gets `403 no_wallet` |
| `GET /api/v1/history?limit=50` | signed in | `{ count, rows }`, newest first, `limit` 1–200, including held and refused. Each row: `txn_id`, `type`, `direction`, `counterparty`, `amount`, `fee`, `effect_on_balance`, `status`, `rule`, `reason`, `channel`, `occurred_at` |
| `GET /api/v1/txn/:id` | the two parties and the ops desk | One transaction, its ledger lines (`total_debit`, `total_credit`, `balanced`) and its audit trail; anyone else gets `404` |
| `GET /api/v1/fees` | anyone, no sign-in | Every fee, limit and rule, read from `backend/lib/wallet/fees.ts` and `rules.ts` |

## Ops desk (admin only)

| Method and path | Does |
|---|---|
| `GET /api/v1/ops/holds` | Held payments with `rule`, `why` and `entries_if_released` |
| `POST /api/v1/ops/holds/:id/release` | Posts the stored entries (balances checked again), audit `hold_released` |
| `POST /api/v1/ops/holds/:id/reject` | Optional `{ "note" }`; posts nothing, audit `hold_rejected` |
| `POST /api/v1/admin/float` | `{ "agent_wallet_id", "amount" }`: issues agent float (`SYS-ISSUE` → `A-`) |

## Screens that call these

| Route | Calls |
|---|---|
| `/wallet` | `GET /balance`, `GET /history?limit=10` |
| `/pay/send`, `/pay/cash-out`, `/pay/merchant`, `/pay?to=&amount=` | `POST /payments/quote`, `POST /payments/confirm` |
| `/wallet/history` | `GET /history?limit=50` |
| `/wallet/profile` | `GET /me` |
| `/agent`, `/agent/history` | `GET /balance`, `GET /history?limit=50` |
| `/agent/cash-in` | `POST /payments/quote` (`cash_in`), `POST /payments/confirm` |
| `/txn/[id]` (core, on `main`) | `GET /txn/:id` |
| `/fees` (core, on `main`) | `GET /fees` |

## Code map

| File | Role |
|---|---|
| `app/(backend)/api/v1/payments/quote`, `/confirm`, `backend/lib/wallet/payments.ts` | Quote and confirm |
| `backend/lib/wallet/fees.ts` | Fees (one place) |
| `backend/lib/wallet/postings.ts` | Ledger entries and export fields per payment type |
| `backend/lib/wallet/rules.ts` | Fraud-rule thresholds (one place) |
| `backend/lib/core/mock-mfs.ts` | Mock payment service |
| `backend/lib/core/ledger-read.ts` | Balance, history, transaction detail |
| `backend/supabase/migrations/*_g1_*.sql` | `payment_quotes`, `claim_quote()`, `lookup_gate()`, `wallet_payment()` |
| `backend/tests/wallet/` | Tests |
