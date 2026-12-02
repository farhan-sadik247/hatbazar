# Hatbazar: productisation report

ITS 501 capstone · four products on one platform · test money only · 30 November 2026

This report describes what Hatbazar is, the rules it keeps, every feature and how it works, the architecture and the data model. It is the single overview. §15 lists, screen by screen, the API each screen calls and the fields it needs; §16 is how to contribute through GitHub; the detailed references are linked at the end (§17).

---

## 1. Summary

**Hatbazar** (হাটবাজার, "the weekly market") is a fictional Bangladeshi fintech and e-commerce platform. Four student groups each own one product, and all four run on **one website, one repository and one shared core**:

| Group | Product | What it does | Export `product_line` |
|---|---|---|---|
| 1 | **HatPay** | A mobile wallet: cash-in and cash-out at agents, send money, pay shops | `wallet` |
| 2 | **HatPay QR** | Shops take wallet payments by QR code and settle their takings | `merchant` |
| 3 | **Hatbazar Store** | An online shop selling Hatbazar's own goods, paid by MFS or cash on delivery | `shop` |
| 4 | **Hatbazar Bazar** | A marketplace where independent sellers list goods; the buyer's money waits in escrow until delivery | `market` |

The shared **core** gives all four: sign-in (PIN + one-time code), a double-entry ledger, an append-only audit log, a separate KYC vault, the ops desk, the data export and the seed data.

**Status:** the backend is complete. It is a JSON API (no screens in scope), live at **https://hatbazar-bd.vercel.app**, on a Supabase Postgres database. It is verified by 216 automated tests, a 13-folder Postman collection run end to end with zero failures, and ten reconciliation checks that all pass on the live data. The seeded history has 1,372 export rows over 21 days, 300+ for every product line.

Everything is **test money**: no real bank, MFS, card or SMS provider is called. Payment providers are mocks inside the app.

---

## 2. Product rules (the non-negotiables)

These eight rules come from the brief and are enforced in code, not just in documents:

| # | Rule | How it is enforced |
|---|---|---|
| 1 | **Test money only** | No real provider is called; the payment services are mocks (`backend/lib/core/mock-mfs.ts`, Test MFS) |
| 2 | **Balances change only through the ledger, never below zero** | Balances are never stored; they are computed from `ledger_entries`. Every posting goes through one database function, `post_transaction()`, which refuses an unbalanced posting or one that would take a no-negative account below zero |
| 3 | **A shop order is paid only after the server validates the payment** | `capture_payment()` looks the payment up itself and checks the approved amount equals the order total. The buyer's "I paid" is never trusted |
| 4 | **PIN and one-time code never stored in plain text, logged or exported** | PIN: scrypt hash with a salt. Code: SHA-256 hash only, deleted on use. Logs keep only error name, code and message; the export reads only the `transactions` table |
| 5 | **The fee is shown before confirming** | Every payment is quote → confirm; settlement is preview → confirm; checkout has a priced preview |
| 6 | **Every hold names its rule and writes an audit line** | A database check refuses a `held` transaction without `rule_name`; every hold writes `hold_placed` with the rule |
| 7 | **Fictional brand, no copy of a live provider** | Brand, names, NIDs and wallet numbers are invented |
| 8 | **Each product brief names its licensed partner** | In each group's `PRODUCT.md` (MFS provider, PSO, escrow holder) |

**Money rules that follow from them:**

- Amounts are whole taka (integers), never decimals.
- Every movement of money is a **transaction** with a readable id (8 characters, e.g. `9KX2A7QP`, no 0/O/1/I) and two or more **ledger lines** whose debits equal credits.
- The ledger and the audit log are **append-only**: database triggers refuse `UPDATE` and `DELETE`.
- A refused payment is still recorded (status `failed`, with the reason), so the dashboard sees refusals.
- A held payment stores its ledger lines aside (`pending`) and posts them only if the ops desk releases it.

---

## 3. Roles and test accounts

| Role | Who | Wallet ids (all fictional, PIN `1234`) | Main ledger account(s) |
|---|---|---|---|
| `customer` | Wallet users and shoppers | `01711000001` – `01711000012` (`…004` is basic tier) | `W-<wallet>` |
| `agent` | Cash-in / cash-out points, one per city | `01811000001` – `01811000005` | `A-<wallet>` (e-float) |
| `merchant` | Shops taking QR payments | `01911000001` – `01911000004` | `MU-<wallet>` unsettled, `MS-<wallet>` settled |
| `seller` | Bazar sellers | `01611000001` – `01611000004` | `S-<wallet>` (owed to the seller) |
| `admin` | The ops desk | `01511000001` | none (sees everything) |

Customers register themselves (mock e-KYC). Agents, merchants and sellers are created by the ops desk or the seed. Admins exist only from the seed. The **e-KYC tier**: a full NID match gives the `full` tier; a partial match (invented NID ending `00`) gives `basic`, with a lower send limit; an NID ending `13` fails the sanction check and is refused.

---

## 4. Features

Each feature lists what it does, why, and its endpoints. All endpoints are under `/api/v1/` unless shown otherwise; full request and response shapes are in `docs/API.md`.

### 4.1 Core (all groups)

**Sign-in with PIN and a one-time code.** Two steps: the wallet id and PIN (`POST auth/login`), then a 6-digit code (`POST auth/verify-otp`). There is no SMS gateway, so the code is returned in a `mock_sms` field as if it had been texted. The session is an encrypted cookie for 8 hours.
- Code: valid 3 minutes, 3 wrong tries, at most 3 sends per sign-in (`auth/resend-otp`).
- Wrong PINs are limited per device (5), per wallet from unknown devices (5) and in total (20), within 15 minutes. A stranger cannot lock the owner out from the owner's own phone.
- Endpoints: `auth/register`, `auth/login`, `auth/verify-otp`, `auth/resend-otp`, `auth/logout`, `me`.

**Registration with mock e-KYC.** Name, city, invented NID, PIN twice, consent. The NID is never stored: only a salted fingerprint goes into the separate KYC vault, and the user row keeps a masked id (`****-****-6789`). All field errors are reported in one response.

**Double-entry ledger.** Every account has a code (`W-01711000001`, `SYS-FEE`, `ESCROW`, …). Balances are `SUM(credit) − SUM(debit)` over its ledger lines, read at request time (`GET balance`). The ops desk sees every account and the trial balance (`GET ops/trial-balance`, `GET admin/balances`).

**Transaction detail.** `GET txn/:id` shows one transaction with its ledger lines (debits = credits) and its audit trail. Only its two parties and the ops desk can open it; anyone else gets the same `404` as for a missing id, so ids cannot be probed.

**Audit log.** Every attempt, posting, refusal, hold, release, sign-in and admin action writes one line: who, what, when, which transaction or order, which rule. Searchable by the ops desk (`GET ops/audit`).

**KYC vault.** A separate database schema (`kyc`) holding only the NID fingerprint, the match result, the sanction result and the time. The app reaches it only through two functions; the export never touches it. The ops desk's KYC list (`GET ops/kyc`) shows match results and masked ids, never the NID, and every opening is audited (`kyc_viewed`).

**Public fees page.** `GET fees` returns every product's fees, limits and rules as data, from the same config files the payments use, so the page cannot drift from what is charged.

**Export and data dictionary.** One CSV for the whole site, one row per transaction (`/export/transactions.csv`, `/export/data_dictionary.csv`, `/export/data_dictionary.md`). Readable by the ops desk, or with `?key=<EXPORT_KEY>` so a Google Sheet can `IMPORTDATA` it for Looker Studio. It carries no names, phone numbers, devices, PINs, codes or NIDs. Each group filters it by `product_line`. `npm run export` writes the same files locally (§9).

**Seed data.** `npm run seed -- --reset` wipes the test data and rebuilds 21 days of history through the real database functions, so the real rules decide every row (§12). A fixed random seed gives the same rows each time.

**Health.** `GET health` reports the database and whether the ledger balances.

### 4.2 Ops desk (admin)

| Feature | Endpoint | What it is for |
|---|---|---|
| Holds desk | `GET ops/holds`, `POST ops/holds/:id/release`, `POST ops/holds/:id/reject` | Review every held payment (wallet and shop) with its rule and why. Release posts the stored lines; reject posts nothing. A shop hold also moves its order |
| Transactions | `GET ops/transactions` | Every transaction with both sides, filters (status, rule, city, channel, wallet, dates), paged |
| Audit search | `GET ops/audit` | Filter by actor, action, transaction, order, rule, text, dates |
| KYC list | `GET ops/kyc` | e-KYC result per user, masked ids only |
| Trial balance | `GET ops/trial-balance` | Debit and credit columns per account and kind |
| Orders | `GET ops/orders`, `POST orders/:id/advance`, `/cancel`, `/refund` | Move, cancel and refund Store and Bazar orders |
| Settle all shops | `POST ops/settle-all` | Settle every shop's takings at once |
| Reconciliation | `GET ops/reconciliation` | Ten checks that the ledger, transactions, orders and payments agree (§10) |
| People and float | `GET`/`POST admin/users`, `POST admin/float` | Create agents, merchants, sellers; issue e-float to agents |

### 4.3 Group 1: HatPay

**Quote, then confirm with the PIN.** Every wallet payment is two steps. `POST payments/quote` returns the counterparty (name shortened to "Tanvir H." so ids cannot be used to build a directory), the amount, the fee and the total, valid for 5 minutes. `POST payments/confirm` with the PIN uses the quote once. Three wrong PINs cancel the quote. Looking up wallet ids is limited to 30 per 10 minutes per account.

| Payment | Who | Counterparty | Fee (D1) |
|---|---|---|---|
| Cash-in | Agent | Customer's wallet | Free |
| Send money | Customer | Another customer | Tk 5 flat |
| Cash-out | Customer | Agent (`A-01811000001`) | 1%, minimum Tk 10 |
| Pay a shop | Customer | Shop (`M-01911000001`) | Free |

**Rules decide inside the database.** Every send, cash-out and shop payment runs through `wallet_payment()`, which checks the rules and posts in one database step, under a lock on the payer, so two payments at the same moment cannot both slip under a limit. Outcomes: `201` posted, `202` held for review, `422` refused (nothing moved).

**Balance, history, detail.** `GET balance`, `GET history` (each row's effect on your balance, including refused and held payments), `GET txn/:id`.

The five wallet rules are in §6.

### 4.4 Group 2: HatPay QR

| Feature | Endpoint | Explanation |
|---|---|---|
| Pay a shop | `payments/quote` with `type: merchant_pay` | Comes from Group 1; free to the customer; the money lands in the shop's **unsettled takings** (`MU-`) |
| Today's takings | `GET merchant/today` | Payments and takings since midnight Bangladesh time, balances, latest payments with shortened names. Held payments are listed but not counted |
| The shop's QR | `GET merchant/qr` (`?format=svg`, `?amount=`) | A QR holding only a pay link with the shop code (and optional fixed amount). Scanning it cannot take money: the customer still sees the fee and enters the PIN |
| Settle now | `GET merchant/settle` (preview), `POST merchant/settle` (amount + PIN) | Moves unsettled takings to the **settled balance** (`MS-`) minus the 1% settlement fee (D3). Settles exactly the amount shown; the PIN is required because a fee is charged |
| Evening job | `GET /api/cron/settle` | Vercel Cron at 21:30 Bangladesh time settles every shop, authenticated by `CRON_SECRET` |
| Settle all | `POST ops/settle-all` | The ops desk does the same by hand |

A merchant can never release a hold on its own takings.

### 4.5 Group 3: Hatbazar Store

| Feature | Endpoint | Explanation |
|---|---|---|
| Catalogue | `GET catalogue`, `GET catalogue/:id` | Public. Search in English or Bangla, categories, stock notes ("Only 3 left", "Sold out") |
| Bag | `GET`/`POST`/`DELETE bag`, `PATCH bag/:product_id` | One Store bag per shopper; stock and a 20-per-line cap checked in the database |
| Checkout preview | `GET checkout?store=shop&method=mfs&city=` | The server prices the order: goods + delivery (Tk 60 Dhaka, Tk 120 elsewhere) + Tk 20 COD charge (D4). `method` is `mfs`, `hatpay` or `cod`; for `hatpay` it also shows the wallet balance before and after |
| Place the order | `POST orders` | One database step: price from the database, **reserve stock**, copy the items, empty the bag. MFS → `pending_payment` with a Test MFS payment; HatPay → `pending_payment` (refused if the wallet holds less than the total); COD → `placed` |
| Test MFS (mock MFS) | `GET`/`POST /api/mock-mfs/payments/:id(/pay)` | The provider's page as an API. Test switch: `normal`, `short` (Tk 100 less), `decline` |
| Capture | `POST orders/:id/capture` | **The only way an MFS order becomes paid** (rule 3). Declined or short → a failed checkout row, nothing taken, pay again (`POST orders/:id/pay`) |
| Pay from HatPay | `GET`/`POST orders/:id/hatpay` | The confirm screen, then the buyer's HatPay PIN. **The only way a HatPay order becomes paid**: the total comes straight from the buyer's own wallet in one database step (D10). Not enough balance → a failed checkout row, nothing taken |
| Orders | `GET orders`, `GET orders/:id` | My orders; one order with items, history, payments and every checkout attempt |
| Delivery | `POST orders/:id/advance` | The ops desk moves Store orders: packed → out for delivery → delivered. COD cash posts on delivery |
| Cancel | `POST orders/:id/cancel` | Only while no money has moved; stock comes back |
| Refund | `POST orders/:id/refund` | Ops desk, with a reason; posts the reverse, money back through the MFS (HatPay orders: back to the wallet), stock back |

### 4.6 Group 4: Hatbazar Bazar

Everything in 4.5 applies, plus:

| Feature | Endpoint | Explanation |
|---|---|---|
| One seller per bag | `POST bag` | A Bazar bag holds one seller's items (each order goes to one seller); a second seller is refused with `409` |
| Escrow | (checkout) | A paid Bazar order's money goes to **`ESCROW`**, not to the seller |
| Seller moves the order | `POST orders/:id/advance` | The seller packs and hands to the courier; **the seller can never mark it delivered** |
| Buyer confirms | `POST orders/:id/received` | "I received it" releases escrow: the seller gets goods − 5% commission (D5), Hatbazar keeps the commission and delivery |
| Seller desk | `GET seller/desk`, `GET seller/orders` | Money owed to the seller (from the ledger), still in escrow, COD to collect; orders with delivery address and the seller's share |
| Listings | `GET`/`POST seller/listings`, `PATCH`/`DELETE seller/listings/:id` | Add, edit, take down, restock (`add_stock`, one atomic step). Every change is audited |

---

## 5. Fees and limits

All values are decided (§13) and each lives in one config file, so a change is one number.

| Item | Value | Paid by | File |
|---|---|---|---|
| Send money | Tk 5 flat | Sender | `backend/lib/wallet/fees.ts` |
| Cash-out | 1% of the amount, minimum Tk 10 | Customer | `backend/lib/wallet/fees.ts` |
| Pay a shop, cash-in | Free | — | `backend/lib/wallet/fees.ts` |
| Daily send limit | Tk 25,000 (basic tier Tk 5,000) | — | `backend/lib/wallet/rules.ts` |
| Monthly send limit | Tk 3,00,000 | — | `backend/lib/wallet/rules.ts` |
| Merchant settlement | 1% of the amount settled, rounded to the taka | Shop | `backend/lib/merchant/fees.ts` |
| Delivery | Tk 60 Dhaka, Tk 120 other cities | Buyer | `backend/lib/shop/fees.ts` |
| Cash-on-delivery charge | Tk 20 | Buyer | `backend/lib/shop/fees.ts` |
| Bazar commission | 5% of the item total | Seller, at release | `backend/lib/shop/fees.ts` |
| Agent commission (unit economics only) | 0.4% of each cash-out | Hatbazar | `PRODUCT.md` |

All fees go to Hatbazar's fee income account, `SYS-FEE`.

---

## 6. Fraud rules

Eight named rules. **Refuse** = recorded as `failed`, nothing moves. **Hold** = recorded as `held` with its ledger lines stored aside; the ops desk releases (the lines post) or rejects (nothing posts). Rules run inside the database in the same step that records the payment.

| Rule | Product | Action | Condition |
|---|---|---|---|
| `daily_send_limit` | Wallet | Refuse | Today's sends (Bangladesh day) + this one > Tk 25,000 (basic tier Tk 5,000) |
| `monthly_send_limit` | Wallet | Refuse | This calendar month's sends + this one > Tk 3,00,000 |
| `velocity` | Wallet, QR | Hold | 5 payment attempts by one wallet in 10 minutes: the 6th is held |
| `cashout_after_cashin` | Wallet | Hold | Cash-out above Tk 5,000 on the day of a Tk 10,000+ cash-in, from a device first seen that day |
| `amount_spike` | Wallet, QR | Hold | Tk 5,000 or more and over 3× the wallet's average payment in the last 7 days (once it has 3+ payments). The memo's "AI rule": a per-wallet baseline instead of one fixed limit |
| `amount_mismatch` | Store, Bazar | Refuse | The payment service approved a different amount from the order total |
| `checkout_velocity` | Store, Bazar | Hold | 5 payment attempts by one buyer in the 10 minutes before this checkout |
| `high_cod` | Store, Bazar | Hold | A cash-on-delivery order above Tk 5,000 |

**Order of checks (wallet):** daily limit → monthly limit → velocity → cash-out after cash-in → amount spike → then the balance. The first rule that fires decides. If none fires but a balance would go below zero, the payment is refused with no rule ("Not enough balance").

**Hold review:** only the ops desk (`admin`) may release or reject. A released shop hold moves its order on (MFS → paid, COD → placed); a rejected one cancels the order and returns the stock. Each decision writes `hold_released` or `hold_rejected`.

---

## 7. Architecture

### 7.1 Stack

| Layer | Choice |
|---|---|
| Application | **Next.js 16** (App Router, Route Handlers), **TypeScript** |
| API | JSON over HTTPS under `/api/v1/`; one response and error shape (`{ "error": { "code", "message", "fields" } }`) |
| Validation | **zod** on every body and query string; unknown fields are refused, not ignored |
| Database | **Supabase Postgres** (cloud), schema changed only through SQL migrations (`backend/supabase/migrations/`, 18 files) |
| Business rules for money | **Postgres functions** (PL/pgSQL), called through Supabase RPC |
| Sessions | **iron-session**: encrypted, httpOnly, `SameSite=Lax` cookie, 8 hours |
| Hashing | Node `crypto.scrypt` (PIN), SHA-256 (codes, NID fingerprint, keys) |
| Hosting | **Vercel** (app + daily cron) and **Supabase** (database), free tiers |
| Tests | **Vitest** with **PGlite** (real Postgres in WebAssembly, every migration applied), and a **Postman** collection run by **newman** |

### 7.2 How a request flows

```mermaid
flowchart TD
    C["Client<br/>Postman / phone / browser"]
    subgraph APP["Next.js Route Handler: app/(backend)/api/v1/.../route.ts"]
        A1["1. requireRole()<br/>who you are (iron-session cookie)"]
        A2["2. readJson / readQuery (zod)<br/>is the input valid?"]
        A3["3. backend/lib/&lt;product&gt;/...<br/>build the request, never trust client amounts"]
        A1 --> A2 --> A3
    end
    subgraph DB["Supabase Postgres: one database transaction, all or nothing"]
        F["Money function<br/>wallet_payment / place_order / capture_payment /<br/>advance_order / settle_merchant ..."]
        L["Lock<br/>per payer / per shop / per bag"]
        R{"Rules<br/>limits, velocity, spike, high_cod ..."}
        RT["record_transaction()<br/>transactions row + audit lines"]
        PT["post_transaction()<br/>ledger_entries: debits = credits, no negative"]
        F --> L --> R
        R -- "passes" --> RT
        R -- "held / refused" --> RT
        RT -- "success" --> PT
    end
    C -- "HTTPS + session cookie hb_session" --> A1
    A3 -- "service-role key (server only)" --> F
    PT --> OUT["JSON response"]
    RT -- "held / failed: nothing posted" --> OUT
    OUT --> S["201 posted · 202 held · 422 refused<br/>401 / 403 / 404 / 409"]
```

### 7.3 Design principles

- **The server decides; the client only asks.** Prices, fees, totals and delivery are always worked out on the server from the database. A client can say *which* bag and *how* to pay, never *how much*.
- **One atomic step per money movement.** Each money flow is one database function that checks, records and posts in a single transaction under a lock. A failure leaves nothing half-done: no "successful" row without its money, no orphan audit line.
- **One place for each number.** Fees and thresholds live in config files (`backend/lib/*/fees.ts`, `backend/lib/*/rules.ts`) and are passed into the database functions as parameters, so the fees page, the quote and the posting cannot disagree.
- **Shared code for API and scripts.** The seed and export scripts call the same library functions and database functions as the API, so the seeded history obeys the same rules.
- **Groups own folders.** `backend/lib/wallet`, `backend/lib/merchant`, `backend/lib/shop`, `backend/lib/bazar`; migrations named `*_core_*`, `*_g1_*` … (`docs/WORKFLOW.md`).

### 7.4 Security model

| Concern | Control |
|---|---|
| Database access | Row-level security on every table with **no policies**; `anon` and `authenticated` roles have no rights. Only the server, holding the service-role key, can read or write. Functions are granted to `service_role` only |
| Secrets | `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, `EXPORT_KEY`, `CRON_SECRET` live in `.env.local` / Vercel, never in git |
| PIN | scrypt with a 16-byte salt; wrong-PIN limits per device, per wallet and in total; shared by sign-in and payment confirmation |
| One-time code | 6 digits, hash only, 3-minute life, 3 tries, 3 sends, deleted on use |
| Sessions | Encrypted cookie, httpOnly, `SameSite=Lax` (a cross-site form cannot use it); JSON-only bodies |
| Enumeration | Counterparty names shortened; wallet-id lookups limited (30 / 10 min); "not yours" answers like "does not exist" (`404`) |
| Personal data | NID never stored (fingerprint in the KYC vault, masked id on the user); the export has no names, phone numbers, devices, PINs, codes or NIDs; logs drop request bodies and database row details |
| Machine access | Export: ops session or `EXPORT_KEY` (24+ chars, timing-safe compare). Cron: `Authorization: Bearer <CRON_SECRET>` |
| Tamper evidence | Ledger and audit log are append-only (database triggers); every hold names its rule (database check) |

### 7.5 Mock providers

| Mock | Used by | Behaviour |
|---|---|---|
| Mock MFS transfer (`backend/lib/core/mock-mfs.ts`) | Wallet payments | Returns a provider reference and the amount approved; the server checks it equals the quote |
| **Test MFS** (`payments` table, `/api/mock-mfs/payments/*`) | Store and Bazar checkout | Acts as an outside provider with its own table. Test credentials MFS `01700000000`, PIN `1111`; test switch `normal` / `short` / `decline`. The shop server looks the payment up itself before an order is paid |
| SMS | Sign-in | The code is returned in `mock_sms` instead of being texted |

### 7.6 Deployment

- **App:** Vercel, https://hatbazar-bd.vercel.app (environment variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, `EXPORT_KEY`, `CRON_SECRET`).
- **Scheduled job:** `vercel.json` runs `GET /api/cron/settle` daily at 15:30 UTC (21:30 Bangladesh).
- **Database:** Supabase (Singapore region), migrations applied with `npm run db:push`.
- **Git:** one repository, branch per piece of work (`core/…`, `g1/…` … `g4/…`), merged to `main` by the repository owner; group branches are kept.

---

## 8. Data model

### 8.1 Chart of accounts

| Code | Kind | Meaning | May go negative |
|---|---|---|---|
| `W-<wallet>` | customer_wallet | A customer's wallet | no |
| `A-<wallet>` | agent_float | An agent's e-float | no |
| `MU-<wallet>` | merchant_unsettled | A shop's takings not yet settled | no |
| `MS-<wallet>` | merchant_settled | A shop's settled balance | no |
| `S-<wallet>` | seller_payable | What Hatbazar owes a Bazar seller | no |
| `SYS-FEE` | fee_income | All fees and commissions | no |
| `SYS-ISSUE` | issuance | Test e-money issued to agents | yes |
| `MFS-CLR` | mfs_clearing | Money the MFS partner collected for us (shop checkouts) | yes |
| `COD-CLR` | cod_clearing | Cash the courier collected and owes us | yes |
| `SHOP-REV` | shop_revenue | Hatbazar Store sales | no |
| `SHOP-DLV` | delivery_income | Store delivery income | no |
| `MKT-DLV` | delivery_income | Bazar delivery income | no |
| `ESCROW` | escrow | Bazar buyer money held until delivery | no |

Per-person accounts are created with the user (by role). A balance is never stored: it is always the sum of the account's ledger lines.

### 8.2 Tables

**Core**

| Table | Purpose | Key columns |
|---|---|---|
| `users` | Everyone who signs in | `id`, `wallet_id` (11-digit, unique), `name`, `role`, `city`, `tier` (full/basic), `masked_id`, `pin_salt`, `pin_hash`, `created_at` |
| `devices` | Devices each user has used (for the new-device rule) | `user_id`, `device`, `first_seen` |
| `otps` | The current one-time code per user | `user_id`, `otp_hash`, `expires_at`, `tries` |
| `login_failures` | Wrong-PIN attempts (limits) | `wallet_id`, `device`, `at` |
| `accounts` | The chart of accounts | `code`, `owner_id`, `kind`, `name`, `may_go_negative` |
| `transactions` | One row per money movement or attempt | `id`, `product_line`, `txn_type`, `from_user`, `to_user`, `amount`, `fee`, `delivery`, `channel`, `city`, `method`, `status` (success/failed/held), `rule_name`, `reason`, `order_id`, `merchant_code`, `provider_ref`, `device`, `pending` (lines stored with a hold), `created_at`, `updated_at` |
| `ledger_entries` | Double-entry lines (append-only) | `txn_id`, `account`, `debit`, `credit` (exactly one side per line), `created_at` |
| `audit_log` | Who did what (append-only) | `at`, `actor`, `action`, `txn_id`, `order_id`, `rule`, `detail` |
| `kyc.kyc_checks` | KYC vault (separate schema) | `user_id`, `nid_fingerprint`, `match_result`, `sanction_clear`, `checked_at` |
| `balances` (view) | Balance per account | `code`, `name`, `kind`, `balance` = Σ credit − Σ debit |

**Group 1**

| Table | Purpose | Key columns |
|---|---|---|
| `payment_quotes` | A priced payment waiting for the PIN (5 minutes, used once) | `user_id`, `type`, `counterparty_id`, `amount`, `fee`, `total`, `channel`, `status`, `pin_tries`, `txn_id`, `expires_at` |
| `lookup_attempts` | Wallet-id lookups (enumeration limit) | `user_id`, `at` |

**Groups 3 + 4**

| Table | Purpose | Key columns |
|---|---|---|
| `products` | Store items (`store = shop`, no seller) and Bazar listings (`store = market`, with seller) | `id`, `store`, `seller_id`, `name`, `bn` (Bangla word), `blurb`, `category`, `price`, `unit`, `stock`, `active` |
| `cart_items` | Bag lines | `user_id`, `product_id`, `qty` (1-20) |
| `orders` | One order (numbers from 50001) | `id`, `store`, `buyer_id`, `seller_id`, `subtotal`, `delivery`, `cod_fee`, `commission`, `total` (= subtotal + delivery + cod_fee, enforced), `method` (mfs/cod/hatpay), `status`, `city`, `address`, `channel`, `txn_id` (the successful checkout) |
| `order_items` | What was bought at what price (a copy) | `order_id`, `product_id`, `name`, `price`, `qty` |
| `order_events` | Every status change | `order_id`, `at`, `status`, `actor`, `note` |
| `payments` | Test MFS, the mock provider's own table | `id` (`PAY…`), `order_id`, `payer_id`, `amount`, `merchant` (SHOP/ESCROW), `status` (created/authorized/declined), `approved_amount`, `mode`, `decided_at`, `captured_at` |

### 8.3 Database functions

| Function | Does |
|---|---|
| `post_transaction()` | Posts ledger lines once: balanced, known accounts, no overspend |
| `record_transaction()` | Inserts the transaction, posts or stores its lines, writes its audit lines, atomically |
| `register_user()`, `kyc_record()`, `kyc_list()` | Registration, KYC vault writes and reads |
| `otp_issue()`, `otp_attempt()`, `pin_gate()`, `pin_ok()` | Sign-in limits |
| `claim_quote()`, `lookup_gate()` | Use a quote once; limit wallet-id lookups |
| `wallet_payment()` | Wallet rules + posting under a per-payer lock |
| `release_hold()`, `reject_hold()` | The holds desk (also moves a held order) |
| `settle_merchant()` | Settlement under a per-shop lock |
| `bag_set()`, `restock_product()` | Bag changes and restocking, atomic |
| `place_order()`, `capture_payment()` | Checkout and payment capture (`high_cod`, `checkout_velocity`, `amount_mismatch`) |
| `advance_order()`, `cancel_order()`, `refund_order()` | Order states, delivery postings, cancel, refund |
| `reconciliation()` | The ten checks (§10) |
| `seed_reset()` | Wipes test data (needs a confirmation phrase) |

### 8.4 Transaction types and postings

| `txn_type` | When | Debit | Credit | `fee_tk` |
|---|---|---|---|---|
| `float_issue` | Ops desk issues e-float to an agent (set-up, left out of the export) | `SYS-ISSUE` | `A-agent` | 0 |
| `cash_in` | Agent loads a customer's wallet | `A-agent` | `W-customer` | 0 |
| `send` | Customer sends money | `W-sender` amount + fee | `W-receiver` amount, `SYS-FEE` fee | 5 |
| `cash_out` | Customer takes cash from an agent | `W-customer` amount + fee | `A-agent` amount, `SYS-FEE` fee | 1%, min 10 |
| `merchant_pay` | Customer pays a shop | `W-customer` | `MU-shop` | 0 |
| `settlement` | Shop settles its takings | `MU-shop` amount | `MS-shop` amount − fee, `SYS-FEE` fee | 1% |
| `checkout` (Store, MFS) | Payment captured | `MFS-CLR` total | `SHOP-REV` goods, `SHOP-DLV` delivery | 0 |
| `checkout` (Bazar, MFS) | Payment captured | `MFS-CLR` total | `ESCROW` total | 0 |
| `checkout` (Store, HatPay) | Buyer confirms with the PIN | `W-buyer` total | `SHOP-REV` goods, `SHOP-DLV` delivery | 0 |
| `checkout` (Bazar, HatPay) | Buyer confirms with the PIN | `W-buyer` total | `ESCROW` total | 0 |
| `cod_collected` (Store) | COD order delivered | `COD-CLR` total | `SHOP-REV`, `SHOP-DLV`, `SYS-FEE` COD charge | COD charge |
| `escrow_release` | Bazar MFS or HatPay order delivered | `ESCROW` total | `S-seller` goods − commission, `SYS-FEE` commission, `MKT-DLV` delivery | commission |
| `cod_collected` (Bazar) | Bazar COD order delivered | `COD-CLR` total | `S-seller` goods − commission, `SYS-FEE` commission + COD charge, `MKT-DLV` delivery | commission + COD charge |
| `refund` | Ops desk refunds an order | the accounts credited before (`SHOP-REV`, `SHOP-DLV`, `SYS-FEE`; or `ESCROW`; or `S-seller`, `SYS-FEE`, `MKT-DLV`) | `MFS-CLR` total (back through the MFS); `W-buyer` total for a HatPay order | minus the fee earned |

Refused and held rows post nothing (held rows keep their lines in `pending`). A `high_cod` hold is a `checkout` row with method `cod` and no ledger lines.

### 8.5 Order states

```mermaid
stateDiagram-v2
    direction LR
    [*] --> pending_payment: place order (MFS)
    [*] --> placed: place order (COD, Tk 5,000 or less)
    [*] --> held: place order (COD above Tk 5,000, high_cod)

    pending_payment --> paid: capture, payment = total
    pending_payment --> pending_payment: declined / amount_mismatch, pay again
    pending_payment --> held: capture, checkout_velocity
    pending_payment --> cancelled: buyer or ops cancels (never paid)

    held --> paid: ops releases (MFS)
    held --> placed: ops releases (COD)
    held --> cancelled: ops rejects, stock back

    paid --> packed: ops (Store) / seller (Bazar)
    placed --> packed: ops (Store) / seller (Bazar)
    placed --> cancelled: buyer or ops cancels
    packed --> out_for_delivery: ops (Store) / seller (Bazar)
    packed --> cancelled: ops cancels (COD only)
    out_for_delivery --> delivered: ops (Store) / buyer confirms (Bazar)
    out_for_delivery --> cancelled: ops cancels (COD only)

    paid --> refunded: ops refunds
    packed --> refunded: ops refunds (MFS)
    out_for_delivery --> refunded: ops refunds (MFS)
    delivered --> refunded: ops refunds

    delivered --> [*]
    refunded --> [*]
    cancelled --> [*]
```

Cancel and refund both return the stock. Cancel is possible only while no money has moved; once it has, the ops desk refunds instead.

| Move | Store | Bazar |
|---|---|---|
| → paid | the server only, after validating the payment | same |
| → packed, → out for delivery | ops desk | the order's seller, or ops desk |
| → delivered | ops desk | **the buyer** ("I received it") or ops desk, never the seller |
| cancel | buyer (waiting for payment, or COD placed); ops desk (COD up to out for delivery) | same |
| refund, release / reject a hold | ops desk | ops desk |

---

## 9. Export and data dictionary

`/export/transactions.csv`, one row per transaction, oldest first, agents' float left out:

| Column | Meaning |
|---|---|
| `txn_id` | Transaction id (8 characters) |
| `occurred_at` | ISO 8601, Bangladesh time (`+06:00`) |
| `product_line` | `wallet`, `merchant`, `shop`, `market`: each group filters on this |
| `city` | The customer's or delivery city |
| `channel` | `app`, `web`, `agent`, `qr` |
| `method` | `mfs`, `cod` or `hatpay` (a Store or Bazar checkout paid from the buyer's HatPay wallet) |
| `txn_type` | §8.4 |
| `amount_tk` | Amount, whole taka |
| `fee_tk` | Fee earned (negative only on a refund) |
| `delivery_tk` | Delivery charged (shop orders) |
| `status` | `success`, `failed`, `held` |
| `rule_name` | The rule that held or refused it (kept after a hold is released or rejected) |
| `merchant_code` | `M-<shop>` on shop payments and settlements |
| `order_id` | Order number (Store, Bazar) |
| `order_status` | The order's status now |

Dashboard formulas: transactions = row count; success rate = `success` / all; fee revenue = Σ `fee_tk` where `success`; held by rule = count by `rule_name` where `held` (or where a rule is named).

---

## 10. Reconciliation

`GET /api/v1/ops/reconciliation` (ops desk) runs ten checks in one database snapshot and names any order, seller or shop that disagrees. All ten pass on the live data:

| Check | What must hold |
|---|---|
| `trial_balance` | Total debits = total credits |
| `fee_income` | `SYS-FEE` = Σ `fee_tk` on successful transactions |
| `mfs_clearing` | `MFS-CLR` = refunds paid back through the MFS − MFS checkouts collected (HatPay orders never touch it) |
| `payments_match` | Every paid MFS or HatPay order has exactly one successful checkout for its total; MFS: linked to a payment approved for exactly that total and captured once; HatPay: a debit of exactly that total on the buyer's own wallet; unpaid orders have none |
| `escrow` | `ESCROW` = totals of Bazar MFS and HatPay orders paid, packed or out for delivery |
| `seller_payable` | Each `S-<seller>` = goods − commission of their delivered orders |
| `store_revenue` | `SHOP-REV` / `SHOP-DLV` = goods / delivery of Store orders sold |
| `bazar_delivery` | `MKT-DLV` = delivery of delivered Bazar orders |
| `cod_clearing` | `COD-CLR` = − totals of COD orders the courier collected |
| `merchant_takings` | Each `MU-<shop>` = its successful shop payments − its settlements |

These are the evidence for each group's "money flow and reconciliation" pages in the project PDF.

---

## 11. Testing and verification

| Layer | What | Result |
|---|---|---|
| Automated tests | 216 Vitest tests on 18 files. Database tests run the real migrations on PGlite (fees, every rule, ledger, holds, settlement, bag, checkout, capture, order states, refunds, shop rules, reconciliation, seed reset, export shape, access rules) | All pass |
| API end to end | Postman collection, 14 folders (0, 1, 1b, 2 … 13), run with `npx newman` against the live data | Every request and every check passes |
| Live reconciliation | `GET ops/reconciliation` on the live database | 10 / 10 checks pass |
| Static checks | TypeScript strict typecheck, ESLint, production build | Clean |

Each Postman folder maps to one feature area: 0 health · 1 auth · 1b auth failures · 2 admin set-up · 3 wallet payments · 4 wallet rules and holds · 5 export · 6 ops desk · 7 merchant QR and settlement · 8 catalogue and bag · 9 checkout and Test MFS · 10 order states, cancel, refund · 11 seller desk · 12 shop rules · 13 reconciliation.

---

## 12. Seed data

`npm run seed -- --reset` rebuilds 21 days ending yesterday (about 7 minutes), with a fixed random seed:

- 26 fictional people (§3), 25 catalogue products (13 Store, 12 Bazar from 4 sellers), Tk 5,00,000 e-float per agent.
- **Wallet:** daily cash-ins, sends, cash-outs and shop payments; planted cases for every wallet rule.
- **Merchant:** extra QR payments; the evening settlement on about 4 nights in 5; shops pressing Settle now.
- **Store:** 12-15 orders a day through checkout, Test MFS (some declined or short), delivery, a few refunds and cancels; planted `checkout_velocity` holds (one left on the holds desk for the demo).
- **Bazar:** 7-10 orders a day; the seller packs and sends, the buyer confirms, escrow released; `high_cod` holds reviewed by the ops desk.

| Product line | Export rows (30 Nov seed) |
|---|---|
| wallet | 319 |
| merchant | 387 |
| shop | 316 |
| market | 350 |
| **Total** | **1,372** (21 days, 6 cities, ledger balanced, every rule fired) |

---

## 13. Decisions

| # | Decision | Value |
|---|---|---|
| D1 | Wallet fees | Send Tk 5; cash-out 1% min Tk 10; pay a shop and cash-in free |
| D2 | Send limits | Tk 25,000 a day (basic Tk 5,000); Tk 3,00,000 a month |
| D3 | Settlement fee | 1% of the amount settled, paid by the shop |
| D4 | Delivery and COD charge | Tk 60 Dhaka, Tk 120 elsewhere; Tk 20 COD |
| D5 | Bazar commission | 5% of the item total, from the seller, at release |
| D6 | Fraud-rule thresholds | As in §6 |
| D9 | Agent commission | 0.4% of each cash-out (unit economics) |
| — | Brand, stack, sign-in, one repository | Hatbazar; Next.js + Supabase; PIN + on-screen code; branches per group |

Still open (not backend): D7 (instructors allow one shared repository) and D8 (who sits on the core team). The full log is in `docs/PLAN.md`.

---

## 14. Scope and known limits

| Item | Status |
|---|---|
| Screens (frontend) | Out of scope for this build: every flow is an API driven from Postman. The design system is in `docs/DESIGN.md` for later |
| Real providers (MFS, SMS, cards) | Mocks only, by design (test money) |
| Unpaid MFS orders | Keep their reserved stock until the buyer or the ops desk cancels; no automatic expiry yet |
| Seller payout | Sellers' balances grow with deliveries; there is no "withdraw" endpoint (the brief stops at "owed to the seller") |
| Agent commission | Used in the unit economics; not posted to the ledger |
| Data | Fictional, regenerated by the seed; the free Supabase project pauses after a week idle |

---

## 15. Screens, APIs and input fields

The backend is complete; screens are not built yet. This section is the contract for whoever builds them: for each screen, the API it calls, the fields the user fills in (with the server's rules) and what the screen shows. The server re-checks every input, so screen-side checks are for comfort only. All bodies are JSON (`Content-Type: application/json`); amounts are whole taka; ids are 11-digit mobile numbers starting `01`.

**Common to every screen**

| Need | How |
|---|---|
| Who is signed in | `GET /api/v1/me` → wallet id, name, role, city, tier (`401` if signed out → go to sign-in) |
| App or website | Send header `X-Channel: app` from the installed app (or set cookie `hb_channel=app`); otherwise the channel is `web` |
| Errors | `{ "error": { "code", "message", "fields": { "<field>": "<what to fix>" } } }`: show `message` at the top and each `fields` entry under its input |
| Results | `201` done · `202` held for review (show the rule and "your balance has not changed") · `422` refused or invalid · `401` sign in · `403` wrong role · `404` not found or not yours · `409` changed meanwhile (reload) · `429` too many tries (wait 15 minutes) |
| Money display | Amounts as `Tk 1,350`; fee shown before every confirm; balances always from the API, never computed on the screen |

### 15.1 Sign-in and registration (everyone)

| Screen | API | Inputs (server rules) | Shows |
|---|---|---|---|
| Register | `POST /api/v1/auth/register` | `wallet_id` (11 digits, `01[3-9]…`) · `name` (3-80 letters) · `city` (one of Dhaka, Chattogram, Sylhet, Khulna, Rajshahi, Barishal, Rangpur, Mymensingh) · `nid` (invented NID) · `pin` (4-5 digits) · `pin_confirm` (same as `pin`) · `consent` (checkbox, must be ticked) | Tier (full/basic) and masked id; errors per field (all at once) |
| Sign in, step 1 | `POST /api/v1/auth/login` | `wallet_id` · `pin` | `mock_sms.otp` (show it as "the SMS we would send") |
| Sign in, step 2 | `POST /api/v1/auth/verify-otp` | `otp` (6 digits) | Then route by role: customer → wallet home, agent → agent desk, merchant → merchant desk, seller → seller desk, admin → ops desk |
| Resend code | `POST /api/v1/auth/resend-otp` | — | A new code (3 sends per sign-in) |
| Sign out | `POST /api/v1/auth/logout` | — | Back to sign-in |

### 15.2 Wallet (Group 1, customer and agent)

| Screen | API | Inputs | Shows |
|---|---|---|---|
| Wallet home | `GET /api/v1/balance`, `GET /api/v1/history?limit=10` | — | Balance "read from the ledger", last payments with their effect (+/−) and status |
| Send money | `POST /api/v1/payments/quote` | `type: "send"` · `to` (receiver's wallet id) · `amount` (1 – 10,00,000) | Confirm screen: receiver's shortened name ("Tanvir H."), amount, **fee Tk 5**, total, balance after, `enough_balance`, expires in 5 minutes |
| Confirm (all payments) | `POST /api/v1/payments/confirm` | `quote_id` (from the quote) · `pin` | `201` receipt (transaction id → `/txn/:id`), `202` held (rule + reason), `422` refused (reason). 3 wrong PINs cancel the quote |
| Cash-out | quote with `type: "cash_out"` | `to` (agent code `A-01811000001` or wallet id) · `amount` | Fee 1%, minimum Tk 10 |
| Pay a shop | quote with `type: "merchant_pay"` | `to` (shop code `M-01911000001`, typed or read from the QR link `?to=`) · `amount` (or `?amount=` from a fixed-amount QR) | "Fee: Free"; shop's trading name |
| Agent: cash-in | quote with `type: "cash_in"` (signed in as the agent) | `to` (customer's wallet id) · `amount` | Agent's float before / after |
| History | `GET /api/v1/history?limit=50` | `limit` (1-200) | Each payment: counterparty, amount, fee, effect, status, rule |
| Transaction | `GET /api/v1/txn/:id` | — | Ledger lines (debits = credits), audit trail |
| Fees and rules page | `GET /api/v1/fees` (no sign-in) | — | Every fee, limit and rule, per product |

### 15.3 Merchant desk (Group 2)

| Screen | API | Inputs | Shows |
|---|---|---|---|
| Today | `GET /api/v1/merchant/today` | — | Payments today, takings today, held count, unsettled and settled balances, last settlement, recent payments (shortened names) |
| Show this QR | `GET /api/v1/merchant/qr?amount=&format=svg` | `amount` (optional fixed amount) · `format` (`json` or `svg`) | The QR image, shop code, "No fee to the customer" |
| Settle now, step 1 | `GET /api/v1/merchant/settle` | — | Unsettled amount, **fee (1%)**, net to the settled balance; or "No unsettled takings" |
| Settle now, step 2 | `POST /api/v1/merchant/settle` | `amount` (exactly the step-1 amount) · `pin` | Result with the transaction id; `409` → show the new amount and ask again |
| Balance | `GET /api/v1/balance` | — | `MU-` unsettled and `MS-` settled |

### 15.4 Store and Bazar (Groups 3 + 4, shopper)

| Screen | API | Inputs | Shows |
|---|---|---|---|
| Catalogue | `GET /api/v1/catalogue` (no sign-in) | `store` (`shop` / `market`) · `q` (search, letters/numbers/spaces, up to 40, English or Bangla) · `category` · `seller` (`S-…`) · `in_stock` (`1`) · `limit`, `offset` | Tiles: name, Bangla word (`bn`), price, unit, stock note ("Only 3 left", "Sold out"); Bazar: seller name and city |
| Product | `GET /api/v1/catalogue/:id` | — | Same, one product |
| Add to bag | `POST /api/v1/bag` | `product_id` · `qty` (1-20, default 1) | The updated bag; `409` "Your Bazar bag holds items from …"; `422` "Only N left" |
| Bag | `GET /api/v1/bag?store=` | — | Two bags (Store, Bazar): lines, subtotal, a `problem` per line to fix, `ready_for_checkout` |
| Change quantity / remove | `PATCH /api/v1/bag/:product_id` | `qty` (0 removes, up to 20) | The updated bag |
| Empty bag | `DELETE /api/v1/bag?store=` | — | Empty bag |
| Checkout | `GET /api/v1/checkout?store=&method=&city=` | `store` · `method` (`mfs` / `hatpay` / `cod`) · `city` (defaults to the buyer's) | Lines, subtotal, **delivery**, **COD charge**, **total**, `wallet` (HatPay: balance before and after), `can_place`, `problems` |
| Place order | `POST /api/v1/orders` | `store` · `method` · `city` (optional) · `address` (10-200 characters) | `201` order (number, total); MFS → go to the payment page with `payment.payment_id`; HatPay → the HatPay PIN screen; COD → "pay the courier"; `202` held (`high_cod`); `422 insufficient_balance` (HatPay, nothing ordered) |
| Pay from HatPay | `GET /api/v1/orders/:id/hatpay`, then `POST` the same path | `pin` (the buyer's HatPay PIN, 4-5 digits) | First the confirm details (store, pay to, total, fee 0, balance before and after); then `200` paid · `202` held (`checkout_velocity`) · `422` not enough balance · `401` wrong PIN |
| Payment page (Test MFS) | `GET /api/mock-mfs/payments/:id`, then `POST …/pay` | `msisdn` (test `01700000000`) · `pin` (test `1111`) · `mode` (test switch: `normal`, `short`, `decline`) | Amount and payee; then return to the order |
| Return from payment | `POST /api/v1/orders/:id/capture` | `payment_id` | `200` paid · `202` held (`checkout_velocity`) · `422` declined or `amount_mismatch` → "Pay again" button |
| Pay again | `POST /api/v1/orders/:id/pay` | — | A new payment → payment page |
| My orders | `GET /api/v1/orders?store=` | — | Orders with status and total |
| Order | `GET /api/v1/orders/:id` | — | Items, status timeline (`history`), payments, attempts |
| Cancel | `POST /api/v1/orders/:id/cancel` | `reason` (optional, up to 200) | Cancelled; or "already paid: the ops desk refunds it" |
| I received it (Bazar) | `POST /api/v1/orders/:id/received` | — | Delivered; the seller is paid |

### 15.5 Seller desk (Group 4)

| Screen | API | Inputs | Shows |
|---|---|---|---|
| Desk | `GET /api/v1/seller/desk` | — | Owed to you, waiting in escrow, COD to collect, orders to pack / send, listings counts |
| Orders | `GET /api/v1/seller/orders?status=` | `status` filter | Items, delivery address, buyer's shortened name, item total, commission, your share, next step |
| Pack / send | `POST /api/v1/orders/:id/advance` | `to` (`packed`, `out_for_delivery`) | New status; `409` names the next step |
| Listings | `GET /api/v1/seller/listings` | — | All listings, including taken down |
| Add listing | `POST /api/v1/seller/listings` | `name` (3-80) · `bn` (Bangla word, up to 20) · `blurb` (up to 200, optional) · `category` (letters, 2-30) · `price` (1 – 10,00,000) · `unit` (e.g. "each", "5 kg") · `stock` (0-10,000) | The new listing |
| Edit listing | `PATCH /api/v1/seller/listings/:id` | Any of `name`, `bn`, `blurb`, `category`, `price`, `unit`, `active` · `add_stock` (± whole number; stock is never set directly) | The listing and what changed |
| Take down | `DELETE /api/v1/seller/listings/:id` | — | Not on sale (put back with `active: true`) |

### 15.6 Ops desk (admin)

| Screen | API | Inputs | Shows |
|---|---|---|---|
| Overview / trial balance | `GET /api/v1/ops/trial-balance?all=1`, `GET /api/v1/health` | `all` (`1` shows zero accounts) | Debit and credit columns per account and kind; balanced yes/no |
| Holds | `GET /api/v1/ops/holds`; `POST …/:id/release`; `POST …/:id/reject` | Reject: `note` (optional, up to 200) | Each hold: rule, why, amount, both sides, order number; the lines that would post |
| Transactions | `GET /api/v1/ops/transactions` | `status` · `product_line` · `txn_type` · `rule` · `city` · `channel` · `method` · `wallet` · `from`, `to` (dates, `YYYY-MM-DD`) · `limit`, `offset` | Paged table with both parties |
| Audit log | `GET /api/v1/ops/audit` | `actor` · `action` · `txn_id` · `order_id` · `rule` · `q` (text, up to 60) · `from`, `to` · `limit`, `offset` | Paged log |
| KYC | `GET /api/v1/ops/kyc` | `match` (`match`, `partial`, `missing`) · `role` · `tier` · `wallet` | Match result, masked id, tier (never the NID) |
| Orders | `GET /api/v1/ops/orders` | `store` · `status` · `method` · `limit`, `offset` | Orders with buyer and seller |
| Move an order | `POST /api/v1/orders/:id/advance` | `to` (`packed`, `out_for_delivery`, `delivered`) | New status; delivery postings |
| Cancel / refund | `POST /api/v1/orders/:id/cancel` · `POST /api/v1/orders/:id/refund` | Cancel: `reason` (optional) · Refund: `reason` (required, 5-200) | Status, refund transaction |
| People | `GET`/`POST /api/v1/admin/users` | `wallet_id` · `name` · `role` (`customer`, `agent`, `merchant`, `seller`) · `city` · `nid` · `pin` | The new user |
| Agent float | `POST /api/v1/admin/float` | `agent_wallet_id` · `amount` (1 – 10,00,000) | Float transaction |
| Settle all shops | `POST /api/v1/ops/settle-all` | — | Shops settled, totals, fees |
| Reconciliation | `GET /api/v1/ops/reconciliation` | — | Ten checks, ok or the rows that disagree |
| Export | `/export/transactions.csv`, `/export/data_dictionary.csv`, `/export/data_dictionary.md` | (signed in as the ops desk; or `?key=` for Google Sheets) | Download links |

---

## 16. GitHub instructions

Repository: https://github.com/farhan-sadik247/hatbazar

Nobody pushes to `main`. Every change goes through a branch and a pull request, and only the repository owner merges into `main`.

### Step 1: Get the latest `main` before you start

Do this every time, before you write any code:

```bash
git checkout main
git fetch origin
git pull origin main
```

If Git says you have local changes or a conflict, sort it out first (see "Fixing a conflict" below). Never start new work on an out-of-date `main`.

### Step 2: Create your own branch

Always work on a new branch, never on `main`:

```bash
git checkout -b <group>/<short-topic>
```

| Who | Prefix | Example |
|---|---|---|
| Group 1, Wallet | `g1/` | `g1/history-filters` |
| Group 2, Merchant QR | `g2/` | `g2/settlement-report` |
| Group 3, Store | `g3/` | `g3/order-tracking` |
| Group 4, Bazar | `g4/` | `g4/seller-payout` |
| Shared core (login, ledger, export) | `core/` | `core/export-columns` |

Work only inside your group's folders (`backend/lib/wallet`, `backend/lib/merchant`, `backend/lib/shop`, `backend/lib/bazar`, your migrations `*_g1_*` …). Ask the PM before you change anything in `backend/lib/core` or another group's folder.

### Step 3: Commit your work

Commit small, clear steps:

```bash
git add <the files you changed>
git commit -m "g1: add date filter to history"
```

- Start the message with your branch prefix (`g1:`, `g2:`, `core:` …) and say what changed.
- Never commit `.env.local`, keys, passwords, PINs or anything secret.
- Run `npm run lint`, `npm run typecheck` and `npm test` before you push. Fix anything red.

### Step 4: Push your branch

```bash
git push -u origin <your-branch-name>
```

### Step 5: Open a pull request on GitHub

1. Go to https://github.com/farhan-sadik247/hatbazar.
2. GitHub shows a yellow bar: **"<your-branch> had recent pushes" → Compare & pull request**. Click it. (Or go to **Pull requests → New pull request**, base: `main`, compare: your branch.)
3. Title: the same as your commit message. Description: what you changed, how you tested it (Postman folder, tests), and any screenshots.
4. **Reviewers** (right side): add **at least one** person, either the PM or your group's back-end lead.
5. Click **Create pull request**. Your job is done.

The reviewer checks it and may ask for changes; push more commits to the same branch and the pull request updates by itself. The owner merges it into `main`. **Do not delete your branch** after it is merged.

### Fixing a conflict

If `git pull` reports a conflict:

1. Open the files Git lists. Look for `<<<<<<<`, `=======`, `>>>>>>>`.
2. Keep the right code and delete the markers.
3. Then:

   ```bash
   git add <the fixed files>
   git commit -m "resolve merge conflict with main"
   ```

4. If your branch falls behind `main` while you work, run `git pull origin main` on your branch, fix any conflicts the same way, and push again.

If you are unsure, stop and ask the PM before forcing anything. Never use `git push --force` on a shared branch.

### Quick checklist

- [ ] Pulled the latest `main` before starting
- [ ] Working on my own branch, not `main`
- [ ] Only my group's files changed
- [ ] No secrets committed
- [ ] Lint, typecheck and tests pass
- [ ] Pushed and opened a pull request with at least one reviewer

---

## 17. Where to find details

| Document | Contents |
|---|---|
| `docs/API.md` | Every endpoint, body and response, steps 0-13, code map, Postman guide |
| `docs/STACK.md` | Stack, repository layout, shared vocabulary |
| `docs/PLAN.md` | Groups, owners, build order, checkpoints, decisions |
| `docs/WORKFLOW.md`, `docs/GIT_GUIDE.md` | Branches, folder ownership, the shared seed, Git in more detail |
| `docs/REFERENCE.md` | Notes from the reference prototype and the build checklist |
| `docs/DESIGN.md` | Design tokens and components |
| `docs/group-1-wallet/` … `docs/group-3-4-store-bazar/` | Each group's product brief, data model, controls, data dictionary, memo template and demo script |
| `backend/postman/hatbazar.postman_collection.json` | The API test collection |
| `backend/supabase/migrations/` | The database, in order |
