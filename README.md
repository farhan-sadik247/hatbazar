# Hatbazar (হাটবাজার)

One website, four products, one ledger. ITS 501 capstone (BRACU SICIP, Batch 02). Hatbazar is a **fictional brand** running on **test money**: no real customer, no real NID, no live wallet or card.

| Product | Group | Where on the site |
|---|---|---|
| HatPay: send money, cash-in and cash-out at agents | 1 | `/wallet`, `/agent` |
| HatPay QR: pay a shop by QR, end-of-day settlement | 2 | `/pay/merchant`, `/merchant` |
| Hatbazar Store: one brand's shop with MFS and cash on delivery | 3 | `/store` |
| Hatbazar Bazar: many sellers, buyer's money in escrow until delivery | 4 | `/bazar`, `/seller` |
| Shared: sign-in, ledger, audit log, ops desk, export | all | `/login`, `/txn`, `/orders`, `/ops` |

Repository: <https://github.com/farhan-sadik247/hatbazar>

> **Markers:** this README is the one to follow for every group. Replace each `TBD` before final submission.

## Live site

- Website: `TBD` (e.g. `https://hatbazar.vercel.app`)
- Install the wallet on a phone: open `/app`, scan the QR, then "Add to Home screen".

## Run it locally

Requirements: Node.js 22+ and npm. No Docker: the database is a free Supabase cloud project.

```bash
git clone https://github.com/farhan-sadik247/hatbazar.git
cd hatbazar
npm install
cp .env.example .env.local      # fill in the four values below (Supabase → Project Settings → API)
npm run db:push                 # core team only: applies backend/supabase/migrations to the cloud project
npm run seed -- --reset         # core team only: WIPES data, then test accounts + 21 days of history
npm run dev                     # http://localhost:3000
```

`.env.local`:

```
NEXT_PUBLIC_SITE_URL=http://localhost:3000
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service_role / secret key from Project Settings → API>
SESSION_SECRET=<32+ random characters>
```

## Test accounts (all fictional)

Every PIN is **1234**. After the PIN, the one-time code appears on screen (no SMS on test money).

| Role | Wallet id | Name | Used by |
|---|---|---|---|
| Customer | 01711000001 | Farzana Akter, Dhaka | All groups |
| Customer | 01711000002 | Tanvir Hasan, Chattogram | G1, G2 |
| Customer (basic tier) | 01711000004 | Imran Hossain, Khulna | G1 |
| Agent | 01811000001 | Hatbazar Point Mirpur, Dhaka | G1, G2 |
| Merchant | 01911000001 | Tong Cha Corner, Mirpur (code `M-01911000001`) | G2 |
| Bazar seller | 01611000001 | Tangail Taant Ghar, Dhaka | G4 |
| Ops desk | 01511000001 | Ops Desk | All groups |

There is also one **super admin** (an ops desk that can open ops desk accounts). It is not listed here on purpose: its number lives only in the project manager's `.env.local` and is hidden from every other account (see [`docs/API.md`](docs/API.md), "Super admin").

Mock payment page for Store and Bazar ("Test MFS"): test MFS number `01700000000`, PIN `1111`. Full list of accounts: `/accounts`.

## Where the data lives

- Supabase Postgres, schema `public`: users, accounts, transactions, `ledger_entries`, `audit_log`, merchants, products, orders.
- Schema `kyc` (the KYC vault): e-KYC results only (read by the ops KYC screen, never by the export).
- Export: `/export/transactions.csv` and `/export/data_dictionary.csv`. One file; each group filters by `product_line`.

## Seed, export, test

```bash
npm run seed -- --reset   # WIPES data; replays 21 days through the real rules (fixed random seed)
npm run export            # writes backend/exports/transactions.csv + the data dictionary
npm test          # fees, rules, ledger, login, orders
```

| Group | Google Sheet | Looker Studio (filter `product_line`) |
|---|---|---|
| 1 HatPay (`wallet`) | TBD | TBD |
| 2 HatPay QR (`merchant`) | TBD | TBD |
| 3 Store (`shop`) | TBD | TBD |
| 4 Bazar (`market`) | TBD | TBD |

## Test the API with Postman

The backend is a JSON API under `/api/v1`. With `npm run dev` running, import [`backend/postman/hatbazar.postman_collection.json`](backend/postman/hatbazar.postman_collection.json) into Postman and run it in order. Endpoints and error codes: [`docs/API.md`](docs/API.md).

## Try each product in five minutes

- **Group 1:** sign in as `01711000001`, send Tk 500 to `01711000002`; stop on the confirm screen (amount, fee, total), then enter the PIN; read the ledger slip. More in [`docs/group-1-wallet/README.md`](docs/group-1-wallet/README.md).
- **Group 2:** sign in as merchant `01911000001` to see the QR; in another browser pay `M-01911000001` as a customer; settle. More in [`docs/group-2-merchant-qr/README.md`](docs/group-2-merchant-qr/README.md).
- **Group 3:** add tea and honey at `/store`, pay by MFS, see the order become paid after the server check. More in [`docs/group-3-4-store-bazar/README.md`](docs/group-3-4-store-bazar/README.md).
- **Group 4:** buy a saree at `/bazar`, watch the seller's held funds, confirm delivery to release escrow. Same file.

## Where to edit

The repo has two halves: everything backend is in **`backend/`** and **`app/(backend)/`**, everything frontend in **`frontend/`** and **`app/(frontend)/`**. Only config files, `docs/`, `public/` and the shared `app/layout.tsx` stay at the root. Folders in brackets, like `(backend)`, are Next.js route groups: they organise files and are **not part of the URL** (`app/(backend)/api/v1/fees/route.ts` still serves `/api/v1/fees`).

| You are working on | Edit here | Never here |
|---|---|---|
| An API endpoint | `app/(backend)/api/v1/<area>/…/route.ts` (keep it thin) | `app/(frontend)/` |
| Business rules, ledger, DB calls | `backend/lib/<core\|wallet\|merchant\|shop\|bazar>/` | `frontend/` |
| A database change | a new file in `backend/supabase/migrations/` (never edit an applied one) | |
| Seed data / export | `backend/scripts/` | |
| Tests | `backend/tests/<area>/` | |
| Postman | `backend/postman/hatbazar.postman_collection.json` | |
| A page (screen) | `app/(frontend)/<route>/page.tsx` | `app/(backend)/`, `backend/` |
| A shared component or browser helper | `frontend/components/`, `frontend/lib/` | `backend/` |
| The UI design reference | `frontend/design/hatbazar-ui-design.html` | |

Your group's folders and reviewers: [`docs/WORKFLOW.md`](docs/WORKFLOW.md) §1. Full tree: [`docs/STACK.md`](docs/STACK.md) §2.

## For the team

| Read | Why |
|---|---|
| [`docs/PLAN.md`](docs/PLAN.md) | Groups, owners, checkpoints, open decisions |
| [`docs/WORKFLOW.md`](docs/WORKFLOW.md) | Branches, pull requests, who reviews what, how we merge to one site |
| [`docs/GIT_GUIDE.md`](docs/GIT_GUIDE.md) | Step-by-step git commands: branch, commit, push, pull request, conflicts, undo |
| [`AGENTS.md`](AGENTS.md) | Hard rules for anyone (or any AI tool) writing code |
| [`docs/CONVENTIONS.md`](docs/CONVENTIONS.md) | Naming, money, definition of done |
| [`docs/DESIGN.md`](docs/DESIGN.md) + [`frontend/design/hatbazar-ui-design.html`](frontend/design/hatbazar-ui-design.html) | How every screen looks and reads |
| [`docs/REFERENCE.md`](docs/REFERENCE.md) | What the instructor's demo build does, and the earlier prototype's rules and postings to reuse for Groups 2–4 |
| [`docs/API.md`](docs/API.md) | The JSON API: conventions, error shape, every endpoint, Postman |
| [`docs/STACK.md`](docs/STACK.md) | Next.js + Supabase, repo layout, auth, ledger, export |
| `docs/group-*/` | Each group's product, data model, API, controls, dictionary, demo, memo |

## The eight gates

1. Test money only. 2. Wallet balances change only through the ledger, never below zero. 3. A shop order is paid only after the server validates the payment. 4. PIN and one-time code never stored in plain text, logged or exported. 5. The fee is shown before confirming. 6. Every hold names its rule and writes an audit line. 7. Fictional brand, no copy of a live provider. 8. Each product brief names its licensed partner.

## Submission

Each group posts in Discord `#assignment-collection`, folder `ITS501-Capstone-Team<number>`: its project PDF (≤ 12 pages), this repository link, the CSV export filtered to its `product_line` with the data dictionary, and its Looker Studio link.
