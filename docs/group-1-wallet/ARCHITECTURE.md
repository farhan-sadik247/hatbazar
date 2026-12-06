# Architecture: HatPay

Owner: back end, with front end for the screen map. Shared foundation: `../STACK.md`.

## Two faces, one codebase

| Face | Device | Who uses it | Pages |
|---|---|---|---|
| Wallet | Phone, installed from the browser | Customer | Home, send, pay a shop, cash-out, history, profile |
| Website | Laptop | Visitors, agents, ops desk, markers | Landing, fees and rules, register, test accounts, agent desk, ops desk |

Same server, same database, same website as Groups 2–4. A payment made on the phone appears on the laptop's ops desk immediately.

## Screen map

Pages are in `app/(frontend)/` (the brackets are route groups, not part of the URL). Payment steps (details, fee and total, PIN) are screens inside one page, not separate routes; the result is the shared transaction page.

| Id | Screen | Route | Role | Built by |
|---|---|---|---|---|
| — | Landing | `/` | anyone | core (on `main`) |
| — | Fees and rules | `/fees` | anyone | core (on `main`) |
| — | Register (mock e-KYC) | `/register` | anyone | core (on `main`) |
| W1, W2 | Sign in: PIN, then the one-time code | `/login` | anyone | core (on `main`) |
| W3 | Wallet home | `/wallet` | customer | Group 1 |
| W4–W6 | Send: details, fee and total, PIN | `/pay/send` | customer | Group 1 |
| Q1–Q2 | Pay a shop: type the code, fee and total, PIN | `/pay/merchant` | customer | Group 1 (Group 2 builds the shop's QR, takings and settlement) |
| — | Pay a shop from a QR link | `/pay?to=M-…&amount=…` | customer | Group 1 |
| — | Cash-out: details, fee and total, PIN | `/pay/cash-out` | customer | Group 1 |
| W7, W9 | Result with ledger slip (sent, held, refused) | `/txn/[id]?result=1` | the two parties, ops | core (on `main`) |
| W8 | History | `/wallet/history` | customer | Group 1 |
| — | Profile | `/wallet/profile` | customer | Group 1 |
| — | Agent desk | `/agent` | agent | Group 1 |
| — | Agent cash-in: details, fee and total, PIN | `/agent/cash-in` | agent | Group 1 |
| — | Agent history | `/agent/history` | agent | Group 1 |
| O1 | Ops: holds | `/ops/holds` | admin | core |
| — | Ops: overview + trial balance, transactions, audit, KYC, export | `/ops/...` | admin | core |
| O2 | Ops: dashboard preview | `/ops/dashboard` | admin | core |
| — | Install the app | `/app` | anyone | core (on `main`) |

Screen code: pages in `app/(frontend)/(wallet)/` and `app/(frontend)/agent/`, components in `frontend/components/wallet/` and `frontend/components/agent/`. Screens call the JSON API only (`api()` in `frontend/lib/api.ts`); the endpoints are in [API.md](API.md).

## One send, layer by layer

```
Phone (W4) ──type, to, amount──▶ POST /api/v1/payments/quote
                                   • zod validation, receiver lookup (lookup_gate: 30 per 10 minutes)
                                   • fee from backend/lib/wallet/fees.ts, total, balance after
                                   • quote saved in payment_quotes for 5 minutes
Phone (W5) ◀──── FeeBox: Tk 500 + Tk 5 = Tk 505, balance after
Phone (W6) ──quote_id, PIN──▶ POST /api/v1/payments/confirm
                     1 quote checks, then the PIN (3 wrong PINs cancel the quote)
                     2 claim_quote(): the quote is used exactly once
                     3 mock MFS transfer() → {ref, amount}; amount must equal the quote
                     4 wallet_payment() in one database step, under a per-wallet lock:
                         audit send_attempt
                         rules: daily_send_limit, monthly_send_limit ──fire──▶ failed + send_refused (422)
                                velocity, amount_spike               ──fire──▶ held + hold_placed (202)
                         post_transaction(entries)  ──insufficient──▶ failed + send_refused (422)
                         audit send_posted (201)
Phone (W7) ◀──── /txn/[id]?result=1: result + ledger slip (read back from ledger_entries)
Laptop      ──── /ops: same id in trial balance, audit log; next export → dashboard
```

## Code ownership

| Path | Owner |
|---|---|
| `app/(frontend)/(wallet)/`, `app/(frontend)/agent/`, `frontend/components/wallet/`, `frontend/components/agent/` | Front end |
| `app/(backend)/api/v1/payments/`, `backend/lib/wallet/payments.ts`, `backend/lib/wallet/postings.ts`, `backend/supabase/migrations/*_g1_*.sql` | Back end |
| `backend/lib/wallet/rules.ts`, `backend/tests/wallet/` | Risk and QA |
| `backend/scripts/seed/wallet.ts`, export columns in `docs/group-1-wallet/DATA_DICTIONARY.md` | Data and analytics |
| `backend/lib/wallet/fees.ts` (fee values) | Product lead approves every change |
