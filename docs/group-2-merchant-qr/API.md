# Server API: HatPay QR

Owner: back end. All money logic runs on the server; the browser never calls Supabase. The backend is a JSON API under `/api/v1` (Route Handlers in `app/(backend)/api/v1/merchant/`, logic in `backend/lib/merchant/`). There are no Server Actions.

Sign-in, the customer's "Pay a shop" payment (quote, then confirm with the PIN), balance, history and the transaction page are shared with Group 1: see [`../group-1-wallet/API.md`](../group-1-wallet/API.md). This file lists what the shop's side adds. Exact bodies and errors: [`docs/API.md` Step 7](../API.md). Screen contract: [`docs/productisation.md` §15.3](../productisation.md). Postman: folders 3 (pay the shop first) and 7.

Sign in as a merchant (`01911000001`–`01911000004`, PIN `1234`). Any other role gets `403`.

## How a customer pays the shop (built by Group 1)

`POST /api/v1/payments/quote` with `{ "type": "merchant_pay", "to": "M-01911000001", "amount": 120 }`, then `POST /api/v1/payments/confirm` with `{ quote_id, pin }`. The fee is 0 ("Free"). Posting: debit `W-<customer>`, credit `MU-<shop>` (unsettled takings). Rules: `velocity` and `amount_spike` can hold it (`202`); a held payment never reaches the takings until the ops desk releases it. `daily_send_limit` does not apply.

## Merchant endpoints

### `GET /api/v1/merchant/today`

Today's counter screen. Today = since 00:00 Bangladesh time.

```json
{
  "merchant_code": "M-01911000001",
  "today": { "since": "2026-12-04T00:00:00+06:00", "payments": 14, "takings": 1860, "held": 1 },
  "balances": { "unsettled": 1860, "settled": 18240, "source": "ledger_entries: MU- (unsettled) and MS- (settled)" },
  "last_settlement": { "txn_id": "K3P9…", "amount": 3460, "fee": 35, "at": "2026-12-03T21:30:02+06:00" },
  "recent": [ { "txn_id": "PR7Z…", "amount": 120, "status": "success", "rule": null, "from": "Farzana A.", "channel": "qr", "occurred_at": "…" } ]
}
```

`takings` counts successful payments only; `held` counts today's held ones. `recent` is the last 20 payments to the shop (any day, any status), with the payer's shortened name. `last_settlement` is `null` before the first one.

### `GET /api/v1/merchant/qr?amount=120&format=svg`

| Query | Rule |
|---|---|
| `amount` | Optional fixed amount, whole taka, 1 – 10,00,000. Leave it out for an open-amount QR |
| `format` | `json` (default) or `svg` |

JSON: `{ merchant_code, name, amount, note: "No fee to the customer.", payload, svg }`. `payload` is the link inside the QR: `https://<site>/pay?to=M-01911000001&amount=120` (only the shop code and the optional amount, never a name or balance). `format=svg` returns the image itself (`image/svg+xml`), so a screen can use it directly as `<img src="/api/v1/merchant/qr?format=svg&amount=120">`. Scanning cannot take money: the customer still sees the fee and enters the PIN on Group 1's `/pay` page.

### `GET /api/v1/merchant/settle` (Settle now, step 1)

Nothing moves.

- Something to settle: `{ merchant_code, can_settle: true, amount, fee, net, settled }`: the whole unsettled amount, the fee (1%, rounded to the taka) and what reaches the settled balance.
- Nothing to settle: `{ merchant_code, can_settle: false, message: "No unsettled takings.", settled }`.

### `POST /api/v1/merchant/settle` (step 2)

Body `{ "amount": 3460, "pin": "1234" }`, where `amount` is exactly the step-1 amount.

| Status | Meaning | Screen does |
|---|---|---|
| `201` | `{ status, txn_id, amount, fee, net, merchant_code, balances }` | Go to `/txn/<txn_id>?result=1` |
| `401 wrong_pin` | Wrong PIN (same wrong-PIN limits as payments) | Show the message, clear the PIN |
| `409 settle_changed` | Less is unsettled now than `amount` (settled meanwhile) | Reload step 1, show the new amount, ask again |
| `422 nothing_to_settle` | Nothing unsettled | Reload step 1 ("No unsettled takings") |
| `429` | Too many wrong PINs | Wait 15 minutes |

**Posting** (`settle_merchant()` in `g2_settlement.sql`, one database step under a per-shop lock): debit `MU-<shop>` amount · credit `MS-<shop>` amount − fee · credit `SYS-FEE` fee. Tk 3,460 → fee Tk 35, net Tk 3,425. A fee that rounds to Tk 0 posts no `SYS-FEE` line. Audit `settlement_posted`, or `settlement_refused` when there is nothing to settle. Settlement only moves money between the shop's own two accounts.

## Shared reads, as a merchant

| Method and path | Returns for a merchant |
|---|---|
| `GET /api/v1/balance` | `accounts: [{ code: "MU-…", balance }, { code: "MS-…", balance }]`; `balance` is the `MU-` one |
| `GET /api/v1/history?limit=50` | Every transaction touching `MU-` or `MS-`: payments in (`merchant_pay`) and settlements, with `effect_on_balance` |
| `GET /api/v1/txn/:id` | Ledger lines and audit trail of a payment or settlement |
| `GET /api/v1/me` | Shop name, wallet id, city |
| `GET /api/v1/fees` | `products.merchant`: the settlement fee |

## Ops desk and the evening job

| Method and path | Who | Does |
|---|---|---|
| `POST /api/v1/ops/settle-all` | ops desk | Settles every shop with unsettled takings, in full: `{ shops, total, fees, settled: [{ merchant_code, txn_id, amount, fee, net }] }` |
| `GET /api/cron/settle` | Vercel Cron, 21:30 Bangladesh time (`vercel.json`) | Same as settle-all; needs `Authorization: Bearer <CRON_SECRET>`, anyone else gets `401` |

## Screens that call these

| Route | Calls |
|---|---|
| `/merchant` | `GET /merchant/today` |
| `/merchant/qr` | `GET /merchant/qr?amount=` (JSON) and `GET /merchant/qr?format=svg&amount=` (the image) |
| `/merchant/settle` | `GET /merchant/settle`, then `POST /merchant/settle` |
| `/merchant/history` | `GET /history?limit=50` |
| `/merchant/profile` | `GET /me`, `GET /balance` |
| `/pay?to=M-…&amount=…` (Group 1) | `POST /payments/quote`, `POST /payments/confirm` |
| `/txn/[id]` (core) | `GET /txn/:id` |
| `/ops/money` (core) | `POST /ops/settle-all` |

## Code map

| File | Role |
|---|---|
| `app/(backend)/api/v1/merchant/{today,qr,settle}/route.ts` | Routes |
| `backend/lib/merchant/desk.ts` | Today, QR, settle preview and settle now |
| `backend/lib/merchant/qr.ts` | The link inside the QR, and the SVG |
| `backend/lib/merchant/fees.ts` | Settlement fee (one place) |
| `backend/lib/merchant/settlement.ts` | `settle_merchant()` calls, settle all shops |
| `app/(backend)/api/cron/settle/route.ts`, `vercel.json` | The 21:30 job |
| `backend/supabase/migrations/*_g2_settlement.sql` | `settle_merchant()` (shops are users with role `merchant` and the `MU-` / `MS-` accounts; there is no separate merchants table) |
| `backend/tests/merchant/` | Tests |
