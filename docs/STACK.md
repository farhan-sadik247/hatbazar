# Stack and shared foundation

All four groups build **one website in one repository**, on the same stack and the same core pieces: login, ledger, audit log, KYC vault, export and installable website. Groups add their own tables and postings on top (see each group's `DATA_MODEL.md`).

## 1. The stack

| Layer | Choice | Why |
|---|---|---|
| Website + installable wallet | **Next.js** (App Router) + **TypeScript** | One codebase serves the laptop website and the phone wallet |
| Styling | **Tailwind CSS** with the tokens in `DESIGN.md`; **Lucide** icons; **Anek Bangla** via `next/font` | Consistent look across groups |
| Server logic | A JSON API: Next.js **Route Handlers** under `app/(backend)/api/v1/` (thin), logic in `backend/lib/` marked `import 'server-only'`. Screens call it with `api()` from `frontend/lib/api.ts`; there are no Server Actions | "Screens display, the server decides" |
| Database | **Supabase Postgres, cloud only** (free tier; no Docker needed). The Supabase CLI is used only to link the project and push migrations | Real transactions, triggers, functions |
| Money posting | One Postgres function, `post_transaction()` | Debits = credits and no-negative enforced in one place |
| Sessions | **iron-session** (encrypted httpOnly cookie) | Simple, no third-party auth needed |
| PIN hashing | Node `crypto.scrypt` with a 16-byte salt | Built in, works on Vercel |
| Validation | **zod** on the server | Same rules for forms and API |
| QR | `qrcode` to draw; typing the code is the fallback to scanning | |
| Installable | `app/manifest.ts` + a small `public/sw.js` | "Add to Home screen" gives the wallet app |
| Tests | **Vitest** (rules, fees, ledger) + optional **Playwright** (login → send → result) | |
| Scripts | `npm run seed` (`backend/scripts/seed/index.ts`), `npm run export` (`backend/scripts/export.ts`) | Seed and export use the same `backend/lib/` code |
| Hosting | **Vercel** + **Supabase** free tiers | Enough for a class demo |

Payment service: each group writes its **own mock MFS API** inside the app (`app/(backend)/api/mock-mfs/...`). No real bKash, Nagad or Rocket sandbox. Shop groups may later add the SSLCommerz sandbox, but the mock is the baseline.

## 2. Repository layout (one repo, one website)

Repository: <https://github.com/farhan-sadik247/hatbazar>. Who owns which folder and how branches work: `WORKFLOW.md`.

The project is split into a **backend** half and a **frontend** half, each with its own top-level folder: `backend/` and `frontend/`. Only what the tools require stays at the root.

Next.js needs every route under `app/` (at the root), so the split there uses **route groups**: a folder in brackets such as `(backend)` organises files but is **not part of the URL**. `app/(backend)/api/v1/fees/route.ts` still answers `/api/v1/fees`.

| Half | Folders | What goes there |
|---|---|---|
| **Backend** | `backend/` (`lib/`, `supabase/`, `scripts/`, `tests/`, `postman/`), `app/(backend)/` | Server-only logic, migrations, seed and export, tests, Postman; the route handlers (JSON API, CSV export, cron) |
| **Frontend** | `frontend/` (`components/`, `lib/`, `design/`), `app/(frontend)/` | Shared components and browser helpers, the UI design reference; the pages. Pages call the JSON API and never import from `backend/` |
| Root (required there) | `app/layout.tsx`, `app/globals.css`, `app/icon.svg`, `public/`, `docs/`, `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.mts`, `eslint.config.mjs`, `vercel.json`, `.env.local`, `.github/` | The `<html>` shell and design tokens, static files, shared docs, and config files that Next.js, npm, Vercel and GitHub look for at the root |

```
hatbazar/
├── backend/                             BACKEND
│   ├── lib/                             server-only logic ("server-only")
│   │   ├── core/                        config, db, auth, ledger, audit, export, ops    ← core
│   │   ├── wallet/                      send, cash-in, cash-out, wallet rules           ← G1
│   │   ├── merchant/                    merchant pay, settlement                        ← G2
│   │   ├── shop/                        cart, checkout, payment check, order states     ← G3 + G4
│   │   └── bazar/                       listings, escrow release                        ← G4
│   ├── supabase/migrations/             YYYYMMDDHHMM_<core|g1|g2|g3|g4>_<what>.sql
│   ├── scripts/                         seed/ (npm run seed), export.ts (npm run export)
│   ├── tests/                           core/, wallet/, merchant/, shop/, bazar/, helpers/
│   ├── postman/                         the Postman collection (one folder per feature area)
│   └── exports/                         npm run export output (git-ignored)
│
├── frontend/                            FRONTEND
│   ├── components/                      Button, Input, FeeBox, LedgerSlip, header, footer (DESIGN.md)  ← core
│   ├── lib/                             browser helpers: API client, session, formatting               ← core
│   └── design/                          hatbazar-ui-design.html, the visual reference
│
├── app/                                 Next.js routes (must be at the root)
│   ├── layout.tsx  globals.css  icon.svg   shared shell: fonts, tokens                  ← core
│   ├── (backend)/                       BACKEND route handlers, no pages
│   │   ├── api/v1/                      the JSON API, one folder per area (WORKFLOW.md)
│   │   ├── api/mock-mfs/                the mock payment service (Test MFS)             ← core
│   │   ├── api/cron/                    Vercel Cron: evening settlement                 ← G2
│   │   └── export/[file]/               public read-only CSV for Google Sheets          ← core
│   └── (frontend)/                      FRONTEND pages only
│       ├── page.tsx                     landing page (/)                                ← core
│       ├── (site)/  login/  txn/  ops/                                                  ← core
│       ├── (wallet)/  agent/                                                            ← G1
│       ├── merchant/                                                                    ← G2
│       ├── store/                                                                       ← G3
│       ├── bazar/  seller/                                                              ← G4
│       └── orders/  mock-pay/                                                           ← G3 + G4
│
├── docs/                                shared documentation
├── public/                              static files (Next.js serves them from /)
└── package.json, tsconfig.json, next.config.ts, vitest.config.mts, eslint.config.mjs, vercel.json
```

`npm run db:push` runs the Supabase CLI with `--workdir backend`, so it finds `backend/supabase/`.

### Shared vocabulary (add new names here in the same PR)

| Thing | Values |
|---|---|
| `users.role` | `customer`, `agent`, `merchant`, `seller`, `admin` |
| `transactions.product_line` | `wallet` (G1), `merchant` (G2), `shop` (G3), `market` (G4) |
| `transactions.txn_type` | `float_issue`, `cash_in`, `send`, `cash_out` (G1) · `merchant_pay` (paid through G1's payments, counted as G2's `merchant` product line), `settlement` (G2) · `checkout`, `cod_collected`, `refund` (G3/G4) · `escrow_release` (G4) |
| Ledger account prefixes | `W-` customer wallet · `A-` agent float · `MU-` / `MS-` merchant unsettled / settled · `S-` Bazar seller payable · system: `SYS-FEE`, `SYS-ISSUE`, `MFS-CLR`, `COD-CLR`, `SHOP-REV`, `SHOP-DLV`, `MKT-DLV`, `ESCROW` |
| Rule names | G1/G2: `daily_send_limit`, `monthly_send_limit`, `velocity`, `cashout_after_cashin`, `amount_spike` · G3/G4: `amount_mismatch`, `checkout_velocity`, `high_cod` |
| Channels | `app`, `web`, `agent`, `qr` |
| Methods | `mfs`, `cod` |

### One export file for the whole site

Columns (every row has all of them; blank where they do not apply):
`txn_id, occurred_at, product_line, city, channel, method, txn_type, amount_tk, fee_tk, delivery_tk, status, rule_name, merchant_code, order_id, order_status`.
Each group's dictionary describes the values its own rows use; each group's dashboard filters on `product_line`.

## 3. Login: PIN, then a one-time code (no SMS)

1. **PIN step** (`/login`): user enters wallet id and PIN. Server loads the user and compares `scrypt(pin, salt)` with the stored hash using `timingSafeEqual`. Wrong → generic error "The wallet id or PIN is not right", audit `login_pin_failed`.
2. **Code issued** only after a correct PIN: a random 6-digit code; store `sha256(user_id + ':' + code)` with `expires_at = now() + 3 minutes`, `tries = 0`. Audit `login_pin_ok`.
3. **Code step** (same page, `/login`): show the code inside the `MockSms` box ("Shown here because test money has no SMS"). The user types or pastes it.
4. **Verify:** hash matches and not expired → **delete the code row**, start the session, record the device, audit `login_ok`. Wrong → `tries + 1`; on the 3rd wrong try or after expiry delete the row and send the user back to the PIN step. Audit `login_otp_failed`.
5. **Session:** iron-session cookie `hb_session` (httpOnly, sameSite=lax, secure in production), lifetime 8 hours or until logout. The code is never reused as a session key.
6. **Logout** destroys the session and writes `logout`.

The code is passed to the code screen in the server response (or a short-lived server-side lookup), never in the URL and never in plain text in the database.

```ts
// backend/lib/core/auth.ts (sketch)
import 'server-only';
import { scryptSync, randomBytes, timingSafeEqual, randomInt, createHash } from 'crypto';

export const hashPin = (pin: string, salt = randomBytes(16).toString('hex')) =>
  ({ salt, hash: scryptSync(pin, salt, 32).toString('hex') });

export const pinMatches = (pin: string, salt: string, hash: string) =>
  /^\d{4,5}$/.test(pin) && timingSafeEqual(scryptSync(pin, salt, 32), Buffer.from(hash, 'hex'));

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const codeHash = (userId: string, code: string) =>
  createHash('sha256').update(`${userId}:${code}`).digest('hex');
```

## 4. Core database (every group)

**Source of truth:** the files in [`backend/supabase/migrations/`](../backend/supabase/migrations/) (`core_foundation`, then `core_post_once`), tested by `backend/tests/core/foundation.test.ts` (runs the migration on PGlite, so `npm test` needs no Docker and no cloud database). Read the file; this section only summarises it.

| Piece | What it guarantees |
|---|---|
| `users`, `devices`, `otps` | PIN stored as `pin_salt` + `pin_hash` (scrypt); one-time codes as SHA-256, deleted on use; wallet ids must look like `01X########` |
| `accounts` | Every ledger account; `may_go_negative` is true only for `SYS-ISSUE`, `MFS-CLR`, `COD-CLR`. System accounts are inserted by the migration |
| `transactions` | One row per attempt. Ids `A–Z 2–9` without `0 O 1 I`; a `held` row must name its `rule_name`; negative `fee` only on a `refund` |
| `ledger_entries` | One side per line, never negative |
| `audit_log` | Who, what, when, which rule |
| Append-only triggers | `UPDATE` and `DELETE` on `ledger_entries` and `audit_log` raise an error. (`TRUNCATE` is allowed so the seed can reset test data.) |
| `post_transaction(p_txn_id, p_entries)` | The only way money moves. Posts each transaction id **once only** (locks the transaction row, refuses an id that already has ledger lines, has no row, or is `failed`). Refuses unbalanced entries, unknown accounts, fractions, and any account going below zero unless `may_go_negative`. Locks the accounts it touches so two payments cannot overspend together |
| `balances` view | `SUM(credit) − SUM(debit)` per account. There is no balance column |

Errors from `post_transaction()` start with `unbalanced:`, `bad entry:`, `already posted:` or `insufficient:<account>`. `backend/lib/core/ledger.ts` wraps the call; `describeLedgerError()` turns these into screen messages.

### Grants: nothing is automatic

The Supabase project has **"Grant API access to new tables automatically" turned off** and **RLS on by default**. So every migration that creates a table or function must, in the same file:

```sql
alter table public.<table> enable row level security;            -- no policies
revoke all on public.<table> from anon, authenticated;
grant select, insert, update, delete on public.<table> to service_role;   -- or less
revoke all on function public.<fn>(…) from public, anon, authenticated;
grant execute on function public.<fn>(…) to service_role;
```

Append-only tables get only `select, insert`. The browser roles (`anon`, `authenticated`) never get anything.

### Server code

```ts
import { db } from "@/lib/core/db";            // server-only Supabase client (secret key)
import { post, D, C } from "@/lib/core/ledger"; // post(txnId, [D("W-…", 505), C("W-…", 500), C("SYS-FEE", 5)])
```

Insert the `transactions` row first, then call `post()` with the same id.

## 5. KYC vault (kept apart, schema `kyc`)

Supabase already uses a schema named `vault` for its own secrets feature, so Hatbazar's KYC vault is the schema **`kyc`**, table `kyc.kyc_checks` (user id, NID fingerprint, match result, sanction tick, check time). The schema is not exposed to the Data API and the browser roles have no access to it.

The server reaches it only through two functions:

| Function | Used by | Returns |
|---|---|---|
| `kyc_record(user_id, fingerprint, match, sanction_clear)` | Registration | — |
| `kyc_list()` | Ops KYC screen only | user id, match result, sanction tick, check time (never the fingerprint) |

Mock e-KYC rule (same for all groups): NID must be 10, 13 or 17 digits; ending in `00` → partial match, basic tier; ending in `13` → sanction hit, registration refused. Fingerprint = `sha256('hatbazar-kyc:' + nid)`; the NID itself is then dropped. The profile keeps only `****-****-` + last 4 digits. The export and dashboard never call the `kyc` functions.

## 6. The path of one payment (all groups)

1. **Details screen** sends the counterparty and amount to `POST /api/v1/payments/quote`.
2. Server validates (zod), looks up the counterparty, computes `quote = { amount, fee, total, balance_after }` from the group's fee file (`backend/lib/wallet/fees.ts`), and saves the quote in the database for 5 minutes (`payment_quotes`).
3. **Confirm screen** shows the `FeeBox` from the quote.
4. **PIN screen** sends `quote_id` and the PIN to `POST /api/v1/payments/confirm`; the server checks the PIN and claims the quote once.
5. Server writes audit `<type>_attempt`, then runs the group's rules in order:
   - refuse rule fires → transaction `failed` with `rule_name`, audit `<type>_refused`;
   - hold rule fires → transaction `held` with `rule_name` and `pending` entries, audit `hold_placed`;
6. Calls the **mock MFS** and checks the returned amount equals the quote.
7. Inserts the transaction row, calls `post_transaction()`. Insufficient balance → `failed`, audit `<type>_refused`.
8. Audit `<type>_posted`. The API answers `201` (posted), `202` (held) or `422` (refused, recorded) with the `txn_id`; the screen goes to `/txn/[id]?result=1`, which shows the `LedgerSlip`.

Steps 5–8 run inside one database function per product (`wallet_payment()` for HatPay) under a lock, so two payments at the same moment cannot both slip under a rule. Shop checkouts (Groups 3 + 4) use their own endpoints (`/api/v1/checkout`, `/api/v1/orders`); see `docs/API.md`.

## 7. Installable website (the "app")

- `app/manifest.ts`: name "Hatbazar", `display: 'standalone'`, `start_url: '/?source=app'`, theme colour `#2B3BAA`, icons 192 and 512 (plus maskable).
- `public/sw.js`: register on HTTPS; cache static assets only; never cache pages that show balances.
- A small client script sets a cookie `hb_channel=app` when `display-mode: standalone` (or `?source=app`), otherwise `web`. The server reads it when recording a transaction's `channel`.
- An `/app` page shows a QR of the site URL and the "Add to Home screen" steps for Android and iPhone.

## 8. Export → Google Sheets → Looker Studio

- `backend/lib/export.ts` builds one row per transaction from `transactions` (+ `orders` for shops). It never reads `users.name`, devices, OTPs, PIN hashes or the `kyc` schema.
- Ops desk button "Write export" (and `npm run export`) writes `transactions.csv`, `data_dictionary.csv` and `data_dictionary.md` to Supabase Storage or `public/export`, served read-only at `/export/transactions.csv`.
- Google Sheet: `=IMPORTDATA("https://<site>/export/transactions.csv")`. Looker Studio connects to that Sheet.
- Times exported as `YYYY-MM-DDTHH:MM:SS+06:00`.

## 9. Seed script

`backend/scripts/seed.ts` resets the database (truncate in dependency order, then re-create test accounts) and replays **21 days** of activity by calling the same `backend/lib/` functions with a moved clock, so every rule fires for real. Use a fixed random seed so a reset gives the same rows. Targets: 300+ rows, 14+ dates, 3+ cities, more than one channel, successes, failures and holds, and at least one hit for each fraud rule.

## 10. Running it

```bash
npm install
cp .env.example .env.local          # fill SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET
npm run dev                         # http://localhost:3000
npm test

# core team only (they change the shared cloud database):
npx supabase login
npx supabase link --project-ref <project-ref>
npm run db:push                     # applies backend/supabase/migrations to the cloud project
npm run seed                        # test accounts + 300+ transactions
npm run export                      # writes the CSV and dictionary
```

Rules for a shared cloud database:

- Only the core team runs `db:push` and `seed` on the shared project; a seed resets everyone's data.
- Teammates who want to experiment create their own free Supabase project (2 per account) and point their own `.env.local` at it.
- Before every checkpoint, open the shared project (free projects pause after a week idle).
