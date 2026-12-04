# Architecture: HatPay QR

Owner: back end, with front end for the screen map. Shared foundation: `../STACK.md`.

## Three faces, one codebase

| Face | Device | Who | Pages |
|---|---|---|---|
| Customer wallet | Phone (installed) | Customer | Home, pay a shop (scan/type), send, cash-out, history |
| Merchant counter | Phone or tablet on the counter | Merchant | QR + code, today's takings, settlement, history |
| Website | Laptop | Visitors, agents, ops desk, markers | Landing, fees, register, agent desk, ops desk |

## Screen map

Pages are in `app/(frontend)/` (brackets are route groups, not part of the URL). Payment and settlement steps are screens inside one page, not separate routes.

| Id | Screen | Route | Role | Built by |
|---|---|---|---|---|
| W1–W2 | Sign in: PIN, then code | `/login` | anyone | core (on `main`) |
| W3–W8 | Wallet home, send, cash-out, history, profile | `/wallet`, `/pay/send`, `/pay/cash-out`, `/wallet/history`, `/wallet/profile` | customer | Group 1 |
| Q1–Q2 | Pay a shop: type the code, fee and total, PIN | `/pay/merchant` | customer | Group 1 |
| — | Pay a shop from the QR link | `/pay?to=M-…&amount=…` | customer | Group 1 |
| W7, W9 | Result + ledger slip (payments and settlements) | `/txn/[id]?result=1` | the two parties, ops | core (on `main`) |
| Q3 | Today: takings, unsettled and settled balances, recent payments | `/merchant` | merchant | **Group 2** |
| — | QR card: show this to pay, optional fixed amount, print | `/merchant/qr` | merchant | **Group 2** |
| Q4 | Settle now: amount, fee, net → PIN → result | `/merchant/settle` | merchant | **Group 2** |
| — | Shop history: payments in and settlements | `/merchant/history` | merchant | **Group 2** |
| — | Shop profile | `/merchant/profile` | merchant | **Group 2** |
| — | Agent desk, cash-in | `/agent`, `/agent/cash-in` | agent | Group 1 |
| O1, O2 | Ops: holds, dashboard | `/ops/holds`, `/ops/dashboard` | admin | core |
| — | Ops: settle all shops now | `/ops/money` | admin | core |

Screen code: pages in `app/(frontend)/merchant/`, components in `frontend/components/merchant/`. Screens call the JSON API only; the endpoints are in [API.md](API.md).

## The QR

- Content: `https://<site>/pay?to=M-01911000001` (plus `&amount=120` for a fixed-amount QR). A URL, so any phone camera opens it; Group 1's `/pay` page fills in the shop and amount. Built by `backend/lib/merchant/qr.ts`.
- Drawn server-side with the `qrcode` package as SVG (`GET /api/v1/merchant/qr?format=svg`); ink on white, quiet zone. The screen shows it as an `<img>`; nothing draws a QR in the browser.
- Only the shop code (and the amount) is in it, never a name or balance. Scanning cannot take money: the customer still sees the fee and enters the PIN.
- Typing the code `M-01911000001` on `/pay/merchant` always works; an in-app camera scanner is optional.

## One QR payment, layer by layer

```
Customer scans QR ─▶ /pay?to=M-01911000001&amount=120 (Group 1 page, shop and amount filled in)
Details ─▶ POST /api/v1/payments/quote {type: merchant_pay} → {amount 120, fee 0, total 120}
Q2 confirm (Fee: Free) ─▶ PIN ─▶ POST /api/v1/payments/confirm {quote_id, pin}
   wallet_payment(): audit merchant_pay_attempt → velocity / amount_spike → post_transaction
   ledger: W-customer debit 120 · MU-merchant credit 120
   audit merchant_pay_posted
Merchant counter (Q3) refreshes ─▶ GET /api/v1/merchant/today: payment in today's takings, Unsettled +120
Settle now (Q4) ─▶ GET /api/v1/merchant/settle {amount 3,460, fee 35, net 3,425}
              ─▶ PIN ─▶ POST /api/v1/merchant/settle {amount 3460, pin}
   settle_merchant(): ledger MU debit 3,460 · MS credit 3,425 · SYS-FEE credit 35
   audit settlement_posted
21:30 every evening ─▶ GET /api/cron/settle (Vercel Cron) settles every shop the same way
```

The merchant screen has a Refresh button and reloads when the tab comes back into view; it may also reload every 10–15 seconds while visible. No websockets.

## Code ownership

| Path | Owner |
|---|---|
| `app/(frontend)/merchant/`, `frontend/components/merchant/` | Front end |
| `app/(backend)/api/v1/merchant/`, `app/(backend)/api/cron/settle`, `backend/lib/merchant/desk.ts`, `qr.ts`, `settlement.ts`, `backend/supabase/migrations/*_g2_*.sql` | Back end |
| `backend/tests/merchant/` (and the shared `velocity` rule in `backend/lib/wallet/rules.ts`, owned by Group 1) | Risk and QA |
| `backend/scripts/seed/merchant.ts`, export columns in `DATA_DICTIONARY.md` | Data and analytics |
| `backend/lib/merchant/fees.ts` (settlement fee) | Product lead approves changes |
