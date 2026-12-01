# Architecture: HatPay QR

Owner: back end, with front end for the screen map. Shared foundation: `../STACK.md`.

## Three faces, one codebase

| Face | Device | Who | Pages |
|---|---|---|---|
| Customer wallet | Phone (installed) | Customer | Home, pay a shop (scan/type), send, cash-out, history |
| Merchant counter | Phone or tablet on the counter | Merchant | QR + code, today's takings, settlement, history |
| Website | Laptop | Visitors, agents, ops desk, markers | Landing, fees, register, agent desk, ops desk |

## Screen map

| Id | Screen | Route | Role |
|---|---|---|---|
| W1–W2 | Sign in: PIN, then code | `/login`, `/login/code` | anyone |
| W3 | Wallet home | `/wallet` | customer |
| Q1 | Pay a shop: scan or type | `/pay/merchant` (`?to=M-…` pre-fills) | customer |
| Q2 | Pay a shop: fee and total | `/pay/merchant/confirm` | customer |
| W6–W7 | PIN, result + ledger slip | `/pay/merchant/pin`, `/txn/[id]?result=1` | customer |
| W4–W8 | Send, cash-out, history | as Group 1 | customer |
| Q3 | Merchant takings + QR | `/merchant` | merchant |
| Q4 | Settlement | `/merchant/settle` | merchant |
| — | Agent desk, cash-in | `/agent`, `/pay/cash-in/...` | agent |
| O1, O2 | Ops: holds, dashboard | `/ops/holds`, `/ops/dashboard` | admin |
| — | Ops: overview + trial balance + "Run settlement for all shops", audit, KYC, export | `/ops/...` | admin |

## The QR

- Content: `https://<site>/pay/merchant?to=M-01911000001` (a URL, so any phone camera opens it).
- Drawn server-side with the `qrcode` package as SVG; ink `#15172E` on white, quiet zone 1 module.
- Scanning inside the app is optional (`html5-qrcode`); typing the code is always available.

## One QR payment, layer by layer

```
Customer scans QR ─▶ /pay/merchant?to=M-01911000001 (shop pre-filled)
Customer enters Tk 120 ─▶ quote() → {amount 120, fee 0, total 120}
Q2 confirm (Fee: Free) ─▶ PIN ─▶ confirmWithPin()
   audit merchant_pay_attempt → velocity rule → mock MFS transfer → post_transaction
   ledger: W-customer debit 120 · MU-merchant credit 120
   audit merchant_pay_posted
Merchant counter (Q3) refreshes ─▶ payment in today's takings, Unsettled +120
21:30 settlement (merchant button or ops "all shops")
   ledger: MU debit 3,460 · MS credit 3,425 · SYS-FEE credit 35
   audit settlement_posted
```

The merchant screen refreshes every 10 seconds (or on focus) to show new takings; no websockets needed.

## Code ownership

| Path | Owner |
|---|---|
| `app/(frontend)/(wallet)`, `app/(frontend)/merchant`, `frontend/components/` | Front end |
| `backend/lib/ledger.ts`, `backend/lib/settlement.ts`, `backend/lib/auth.ts`, `app/(backend)/api/mock-mfs`, `backend/supabase/migrations` | Back end |
| `backend/lib/rules.ts`, `backend/tests/` | Risk and QA |
| `backend/scripts/seed.ts`, `backend/lib/export.ts` | Data and analytics |
| `backend/lib/config.ts` | Product lead approves changes |
