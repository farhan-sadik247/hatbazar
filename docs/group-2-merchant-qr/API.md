# Server API: Hatbazar Pay by QR

Owner: back end. Everything in `../group-1-wallet/API.md` applies (register, login, quote, confirmWithPin, holds, export). This file lists the additions.

**Built (backend):** see [`docs/API.md` step 7](../API.md) for the exact routes, bodies and responses: `GET /api/v1/merchant/today`, `GET /api/v1/merchant/qr` (`?format=svg`), `GET` + `POST /api/v1/merchant/settle` (amount and fee first, then the PIN), `POST /api/v1/ops/settle-all`, `GET /api/cron/settle` (21:30 job). The table below is the original plan; where it differs, step 7 is what exists. Settle now asks for the PIN because it charges a fee (the fee is shown before confirming).

## Server Actions and routes added

| Action / route | Who | Input | Does | Output / errors |
|---|---|---|---|---|
| `GET /merchant` | merchant | — | QR (SVG), code, today's takings, unsettled and settled balances | Page |
| `GET /merchant/qr.svg` | merchant | — | The shop's QR as SVG (for printing) | SVG |
| `quote` with `type = merchant_pay` | customer | `to` (`M-…` or wallet id), amount | Resolves the shop, fee 0, draft | Confirm screen; error "No shop has the code …" |
| `settleNow` | merchant | — | Settles the whole `MU-` balance, fee 1%, audit `settlement_posted` | Result page with ledger slip; error "No unsettled takings" |
| `settleAll` | admin | — | Runs `settleNow` for every shop with a positive `MU-` balance | Flash: which shops settled |
| `POST /api/cron/settle` | scheduler (secret header) | — | Same as `settleAll`, for a 21:30 schedule (Vercel Cron) | `{ settled: [...] }` |

## Payment path for a QR payment

1. audit `merchant_pay_attempt`.
2. `velocity` → `held`, audit `hold_placed` (most likely rule at a busy stall).
3. Mock MFS `transfer` → amount check.
4. `post_transaction()`: `W-customer` debit, `MU-merchant` credit.
5. audit `merchant_pay_posted`.

`daily_send_limit` does not apply to merchant pay. `cashout_after_cashin` applies to cash-out only.

## Mock MFS

Same contract as Group 1:

```json
POST /api/mock-mfs/transfer
{ "txn_id": "PR7ZK2QA", "type": "merchant_pay", "amount": 120, "from": "01711000001", "to": "M-01911000001" }
→ { "ref": "HP3MZ8Q2KX4N", "amount": 120, "status": "approved" }
```

## Read-only JSON (optional)

| Route | Returns |
|---|---|
| `GET /api/v1/merchant/today` | `{ count, total_tk, unsettled_tk, settled_tk, rows: [...] }` for the signed-in merchant |
| `GET /api/v1/balance` | Customer: `W-` balance; merchant: `{ unsettled, settled }` |
| Others | As Group 1 (`/me`, `/quote`, `/history`, `/fees`) |
