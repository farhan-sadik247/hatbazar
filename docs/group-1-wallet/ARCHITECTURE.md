# Architecture: HatPay

Owner: back end, with front end for the screen map. Shared foundation: `../STACK.md`.

## Two faces, one codebase

| Face | Device | Who uses it | Pages |
|---|---|---|---|
| Wallet | Phone, installed from the browser | Customer | Home, send, pay a shop, cash-out, history, profile |
| Website | Laptop | Visitors, agents, ops desk, markers | Landing, fees and rules, register, test accounts, agent desk, ops desk |

Same server, same database, same website as Groups 2–4. A payment made on the phone appears on the laptop's ops desk immediately.

## Screen map

| Id | Screen | Route | Role |
|---|---|---|---|
| — | Landing | `/` | anyone |
| — | Fees and rules | `/fees` | anyone |
| — | Register (mock e-KYC) | `/register` | anyone |
| W1 | Sign in: PIN | `/login` | anyone |
| W2 | One-time code | `/login/code` | anyone |
| W3 | Wallet home | `/wallet` | customer |
| W4–W6 | Send: details, fee and total, PIN | `/pay/send`, `/confirm`, `/pin` | customer |
| Q1–Q2 | Pay a shop (built by Group 1; Group 2 adds the shop's QR, takings and settlement) | `/pay/merchant`, `/confirm`, `/pin` | customer |
| — | Cash-out (same four steps) | `/pay/cash-out/...` | customer |
| W7, W9 | Result with ledger slip | `/txn/[id]?result=1` | participants, ops |
| W8 | History | `/wallet/history` | customer, agent |
| — | Profile and devices | `/wallet/profile` | signed in |
| — | Agent desk, cash-in (four steps) | `/agent`, `/pay/cash-in/...` | agent |
| O1 | Ops: holds | `/ops/holds` | admin |
| — | Ops: overview + trial balance, transactions, audit, KYC, export | `/ops/...` | admin |
| O2 | Ops: dashboard preview | `/ops/dashboard` | admin |
| — | Install the app | `/app` | anyone |

## One send, layer by layer

```
Phone (W4) ──amount, receiver──▶ Server Action quoteSend()
                                   • zod validation, receiver lookup
                                   • quote = {amount, fee, total} from backend/lib/config.ts
                                   • draft saved in session
Phone (W5) ◀──── FeeBox: Tk 500 + Tk 5 = Tk 505
Phone (W6) ──PIN──▶ Server Action confirmSend()
                     1 pinMatches()            ──fail──▶ audit pin_failed
                     2 audit send_attempt
                     3 rules: daily_send_limit ──fire──▶ failed + audit send_refused
                              velocity         ──fire──▶ held + pending entries + audit hold_placed
                     4 mock MFS transfer()  → {ref, amount}; amount must equal quote
                     5 insert transactions row
                     6 rpc post_transaction(id, entries)  ──insufficient──▶ failed + send_refused
                     7 audit send_posted
Phone (W7) ◀──── result + ledger slip (read back from ledger_entries)
Laptop      ──── /ops: same id in trial balance, audit log; next export → dashboard
```

## Code ownership

| Path | Owner |
|---|---|
| `app/(frontend)/(wallet)`, `app/(frontend)/(site)`, `frontend/components/` | Front end |
| `backend/lib/ledger.ts`, `backend/lib/auth.ts`, `app/(backend)/api/mock-mfs`, `backend/supabase/migrations` | Back end |
| `backend/lib/rules.ts`, `backend/tests/rules.test.ts` | Risk and QA |
| `backend/lib/export.ts`, `backend/scripts/seed.ts`, `backend/scripts/export.ts` | Data and analytics |
| `backend/lib/config.ts` (fee and limit values) | Product lead approves every change |
