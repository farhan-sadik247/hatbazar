# Group 1: HatPay

A personal wallet on test money: open a wallet with mock e-KYC, cash in at a Hatbazar Point agent, send money, pay a shop and cash out. It lives inside the one Hatbazar website and installs on a phone as the wallet app. Install, run and test accounts: the [root README](../../README.md).

## What Group 1 owns in the repo

| Area | Path |
|---|---|
| Wallet screens: home, send, cash-out, history, profile | `app/(frontend)/(wallet)/` |
| Agent desk and cash-in | `app/(frontend)/agent/` |
| Send, cash-in, cash-out and the three wallet rules | `backend/lib/wallet/` |
| Migrations | `backend/supabase/migrations/*_g1_*.sql` |
| Seed scenarios | `backend/scripts/seed/wallet.ts` |
| Tests | `backend/tests/wallet/` |
| Docs | `docs/group-1-wallet/` |

Branches: `g1/<topic>` (e.g. `g1/send-money`). Uses the core (login, ledger, audit, ops, export). Group 1 also owns the customer's "Pay a shop" payment (a Group 1 must-have); Group 2 builds the shop's side. See [`WORKFLOW.md`](../WORKFLOW.md).

## Try it in five minutes

1. Sign in as `01711000001`, PIN 1234, type the code shown.
2. Send Tk 500 to `01711000002`. Stop on the confirm screen: amount, fee, total. Then enter the PIN.
3. Open the result: read the ledger slip. Debits equal credits.
4. Send Tk 15,000 then Tk 12,000 the same day: the second is refused with `daily_send_limit`.
5. Sign in as agent `01811000001`: cash in Tk 2,000 for `01711000001`.
6. Sign in as the ops desk `01511000001`: find the transactions, audit lines and trial balance.

## Documents

| File | For |
|---|---|
| [PRODUCT.md](PRODUCT.md) | Product brief (PDF pp. 1–2) |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Screens, routes, one send layer by layer |
| [DATA_MODEL.md](DATA_MODEL.md) | Accounts and postings (PDF pp. 3–5) |
| [API.md](API.md) | The JSON API the wallet and agent screens call |
| [CONTROLS.md](CONTROLS.md) | Vault, three rules, audit, playbook (PDF pp. 6–8) |
| [DATA_DICTIONARY.md](DATA_DICTIONARY.md) | Export and dashboard |
| [DEMO.md](DEMO.md) | Ten-minute demo and defence |
| [MEMO.md](MEMO.md) | Decision memo (PDF pp. 9–10) |
