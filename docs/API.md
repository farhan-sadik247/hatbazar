# Hatbazar API (core)

The backend is a JSON API built with Next.js Route Handlers under `app/(backend)/api/v1/`. Route files stay thin (read JSON, check the session, call `backend/lib/`, return JSON); the logic lives in `backend/lib/`. Groups add their own endpoints under `/api/v1/<area>/` in the same style and list them in their group's `API.md`.

Try every endpoint with the Postman collection in [`backend/postman/hatbazar.postman_collection.json`](../backend/postman/hatbazar.postman_collection.json).

## Conventions

| Thing | Rule |
|---|---|
| Base path | `/api/v1` |
| Request body | JSON only, with `Content-Type: application/json` (anything else gets `415`) |
| Session | Encrypted, httpOnly cookie `hb_session` (8 hours). Postman and browsers send it automatically |
| Device | Cookie `hb_device`, a random id per browser/Postman client, used by the new-device rule |
| Money | Whole taka as integers |
| Time | ISO 8601 |
| Caching | Every response is `Cache-Control: no-store` |

### Error shape

Every error, on every endpoint:

```json
{ "error": { "code": "validation", "message": "Some fields need fixing.", "fields": { "pin": "The PIN is 4 or 5 digits." } } }
```

| Status | `code` examples | Meaning |
|---|---|---|
| 400 | `bad_json` | Body is not valid JSON |
| 401 | `unauthenticated`, `invalid_credentials`, `otp_invalid`, `otp_expired` | Not signed in, or wrong PIN or code |
| 409 | `wallet_taken`, `no_login_in_progress` | Conflicts with the current state |
| 415 | `unsupported_media_type` | Not sent as JSON |
| 422 | `validation`, `kyc_refused` | Fields need fixing (`fields` says which) |
| 429 | `too_many_attempts`, `too_many_codes` | Too many wrong PINs, or too many codes sent for one sign-in |
| 500 | `internal` | Server error; nothing was changed |

## Fees and limits (public)

### `GET /api/v1/fees`
No sign-in. Every product's fees, limits and fraud rules as data, read from the same files the payments use (`backend/lib/wallet/fees.ts`, `backend/lib/wallet/rules.ts`), so a fee page cannot drift from what is charged.

```json
{
  "brand": "Hatbazar", "test_money": true, "currency": "BDT, whole taka",
  "products": {
    "wallet": {
      "group": 1, "name": "HatPay",
      "fees": [ { "type": "send", "label": "Send money", "fee": "Tk 5 flat", "kind": "flat", "value": 5, "paid_by": "sender" }, … ],
      "limits": { "daily_send": { "full": 25000, "basic": 5000 }, "monthly_send": { "all": 300000 }, … },
      "rules": [ { "name": "daily_send_limit", "action": "refuse", … }, … ],
      "quote": { "valid_for_seconds": 300, "wrong_pins_before_cancel": 3 }
    }
  }
}
```
Groups 2–4 add their product here when it exists (one line each in `app/(backend)/api/v1/fees/route.ts`).

## Step 0: health

### `GET /api/v1/health`
No sign-in. Checks the server can reach Supabase and that the ledger balances.

```json
{
  "status": "ok",
  "time": "2026-11-29T16:40:00.000Z",
  "database": { "status": "up", "latency_ms": 85 },
  "ledger": { "total_debit": 0, "total_credit": 0, "balanced": true, "lines": 0, "accounts": 8 }
}
```

`503` with `"status": "degraded"` if the database cannot be reached (check `.env.local`).

## Step 1: auth

Sign-in is two steps: **PIN, then a one-time code**. The PIN is checked against a salted scrypt hash; the code is stored only as a SHA-256 hash, lasts 3 minutes and is deleted once used.

**Limits** (checked inside the database under a lock, so parallel requests cannot race past them):

| Limit | Value | After the limit |
|---|---|---|
| Wrong codes per sign-in | 3, **kept across resends** | Code deleted; enter the PIN again |
| Codes sent per sign-in (first + resends) | 3 | `429 too_many_codes`; enter the PIN again |
| Wrong PINs per wallet, all devices together (main cap) | 5 per 15 minutes | `429 too_many_attempts` for every device the owner has never signed in from. **The owner's known devices can still try**, so a stranger cannot lock the owner out |
| Wrong PINs per wallet from one device | 5 per 15 minutes | `429` for that device |
| Wrong PINs per wallet, absolute ceiling | 20 per 15 minutes | `429` for every device, including the owner's |

Changing or deleting the `hb_device` cookie does not earn more guesses: the main cap counts all devices together. Test money has no SMS, so the code comes back in the login response as `mock_sms` (turn this off with `HATBAZAR_SHOW_OTP=false`).

### `POST /api/v1/auth/register`
Opens a **customer** wallet with mock e-KYC. Agents, merchants, sellers and the ops desk are created by the seed script.

```json
{
  "wallet_id": "01799000001",
  "name": "Postman Tester",
  "city": "Dhaka",
  "nid": "1990123456789",
  "pin": "1234",
  "pin_confirm": "1234",
  "consent": true
}
```

- `city`: Dhaka, Chattogram, Sylhet, Khulna, Rajshahi, Barishal, Rangpur, Mymensingh.
- `nid`: invented, 10, 13 or 17 digits. Ending in `00` → partial match, **basic** tier. Ending in `13` → refused by the sanction check (`422 kyc_refused`).

`201`:
```json
{ "user": { "wallet_id": "01799000001", "name": "Postman Tester", "role": "customer", "city": "Dhaka", "tier": "full", "masked_id": "****-****-6789" }, "next": "POST /api/v1/auth/login" }
```

Creates, in one database transaction: the user, the `W-<wallet_id>` ledger account and the KYC vault record. Audit: `wallet_opened` or `kyc_refused`.

### `POST /api/v1/auth/login`
```json
{ "wallet_id": "01799000001", "pin": "1234" }
```
`200`:
```json
{ "status": "otp_required", "next": "POST /api/v1/auth/verify-otp", "expires_in": 180,
  "mock_sms": { "otp": "482915", "note": "Shown because test money has no SMS gateway." } }
```
Wrong wallet id or PIN → `401 invalid_credentials` (same answer for both, so wallet ids can't be discovered). Over a PIN limit → `429 too_many_attempts`. Audit: `login_pin_ok` / `login_pin_failed` / `login_locked`.

### `POST /api/v1/auth/verify-otp`
```json
{ "otp": "482915" }
```
`200`:
```json
{ "status": "signed_in", "user": { "wallet_id": "01799000001", "name": "Postman Tester", "role": "customer", "city": "Dhaka", "tier": "full", "masked_id": "****-****-6789" } }
```
Wrong code → `401 otp_invalid` (with tries left); third wrong code, expired or already used → `401 otp_expired`, start again at login. Records the device. Audit: `login_ok` / `login_otp_failed`.

### `POST /api/v1/auth/resend-otp`
No body. New code for the sign-in in progress (`409 no_login_in_progress` otherwise). Wrong-code tries carry over. After 3 codes → `429 too_many_codes` and the sign-in is cancelled. Audit: `otp_resent` / `otp_resend_refused`.

### `POST /api/v1/auth/logout`
No body. Ends the session; safe to call when signed out. Audit: `logout`.

### `GET /api/v1/me`
`200 { "user": { … } }`, or `401 unauthenticated`. Never returns the PIN hash, salt or NID.

### Reset PIN (signed out)

Two steps, like sign-in: **wallet id + NID, then a one-time code + the new PIN**. The NID is the one given when the wallet was opened; it is checked against the KYC vault's fingerprint (`kyc_nid_matches()`), so the NID itself is still never stored. Seeded test people have NID `1990` + their wallet id without the leading `01` (`01711000001` → `1990711000001`; basic-tier people end in `00`).

#### `POST /api/v1/auth/forgot-pin`
```json
{ "wallet_id": "01711000001", "nid": "1990711000001" }
```
`200`:
```json
{ "status": "otp_required", "next": "POST /api/v1/auth/reset-pin", "expires_in": 180,
  "mock_sms": { "otp": "482915", "note": "Shown because test money has no SMS gateway." } }
```
Wrong wallet id or NID → `401 invalid_details` (same answer for both). A wrong NID counts toward the **same wrong-PIN limits** as sign-in (table above), so it cannot be guessed faster than a PIN: over a limit → `429 too_many_attempts`. On success the browser is signed out and the reset waits in the session. Audit: `pin_reset_started` / `pin_reset_failed` / `pin_reset_locked`.

#### `POST /api/v1/auth/reset-pin`
```json
{ "otp": "482915", "pin": "54321", "pin_confirm": "54321" }
```
`200 { "status": "pin_reset", "wallet_id": "01711000001", "next": "POST /api/v1/auth/login" }`. The code follows the sign-in rules (3 minutes, 3 wrong tries): wrong code → `401 otp_invalid`; third wrong, expired or used → `401 otp_expired`, start again at forgot-pin. No reset in progress → `409 no_reset_in_progress`. `set_pin()` saves the new hash and, in the same step, clears the wallet's wrong-PIN count and any unused code. Then sign in with the new PIN. Audit: `pin_reset` / `pin_reset_otp_failed`.

Test money shows the code on screen, so on this test system anyone who knows a wallet id and its NID can reset that PIN. With a real SMS gateway (`HATBAZAR_SHOW_OTP=false`) the code would reach only the phone.

### `POST /api/v1/me/pin` (change PIN, signed in)
```json
{ "pin": "1234", "new_pin": "54321", "new_pin_confirm": "54321" }
```
`200 { "status": "pin_changed" }`. The new PIN must differ from the current one (`422 validation`, on `new_pin`). Wrong current PIN → `401 wrong_pin`, counted toward the wrong-PIN limits (`429 too_many_attempts` over them). Signed out → `401 unauthenticated`. Other signed-in devices stay signed in until their session ends. Audit: `pin_changed` / `pin_failed` (detail "PIN change").

## Step 2: test people and agent float

### One-time set-up: `npm run seed:basics`
Run once against the database in `.env.local` (core team only on the shared project). Creates the fixed, fictional test accounts from the README, all with PIN **1234**, gives each agent **Tk 5,00,000** of test e-money float, and adds the catalogue (step 8) when it is empty. Running it again skips everything that exists.

| Role | Wallet ids |
|---|---|
| Ops desk (admin) | `01511000001` |
| Agents | `01811000001`–`01811000005` (Mirpur, Agrabad, Zindabazar, Sonadanga, Shaheb Bazar) |
| Merchants | `01911000001`–`01911000004` |
| Bazar sellers | `01611000001`–`01611000004` |
| Customers | `01711000001`–`01711000012` (`01711000004` is basic tier) |

Customers start with Tk 0; they get money through agent cash-in (step 3).

### Admin endpoints (ops desk only)
Sign in as `01511000001` first. Any other role gets `403 forbidden`; signed out gets `401`.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/admin/users?role=agent` | — | Users with the balance of their main account (`W-`, `A-`, `MU-`, `S-`), read from the ledger. `role` is optional |
| `POST /api/v1/admin/users` | `{ "wallet_id", "name", "role": "agent" \| "merchant" \| "seller" \| "customer", "city", "nid", "pin" }` | `201 { user }`. Same mock e-KYC as register. `409 wallet_taken` if it exists |
| `POST /api/v1/admin/float` | `{ "agent_wallet_id": "01811000001", "amount": 100000 }` | `201 { txn_id, agent, amount }`. Debit `SYS-ISSUE`, credit `A-<wallet>`. `404 agent_not_found` if the wallet is not an agent |
| `GET /api/v1/admin/balances` | — | Every ledger account with its balance, and the trial-balance totals (`balanced: true`) |

Admins cannot be created through the API by the ops desk; the seeded ops desk comes from the seed, and further ops desk accounts can only be opened by the super admin (below).

### Super admin
One ops desk account (role `admin`) carries the `super_admin` flag (migration `core_super_admin`). It can do everything the ops desk can, and also:

- open ops desk accounts: `POST /api/v1/admin/users` with `"role": "admin"` (anyone else gets `403 forbidden`);
- see super admin rows in `GET /api/v1/admin/users` (with `super_admin: true`) and `GET /api/v1/ops/kyc`.

**Who it is is not in the code or the repository.** The project manager puts it in `.env.local` only (`SUPERADMIN_WALLET_ID`, `SUPERADMIN_PIN`, optional `SUPERADMIN_NAME`, `SUPERADMIN_CITY`; placeholders in `.env.example`) and runs `npm run superadmin` (creates it, or updates its name, city and PIN). `npm run seed -- --reset` and `seed:basics` restore it from the same values. The script never prints the number or the PIN.

**Its wallet id is private.** Every other account sees super admin rows left out of the people and KYC lists, and two database triggers replace its wallet id with `super-admin` in `audit_log` (actor and detail) and `order_events` (actor and note) before the row is written, whatever wrote it (API code, database functions, sign-in lines). `GET /api/v1/me` returns `super_admin: true` only to the super admin itself. Nobody can make a super admin through the API.

### `record_transaction()`: how every payment is saved
All money movements go through one database function that, in one transaction, inserts the transaction row, posts its ledger entries (if `success`) or stores them (if `held`), and appends its audit lines. If any part fails nothing is kept. Server code calls it through `recordTransaction()` in `backend/lib/core/record.ts`. Step 3 payments use the same call.

## Step 3: wallet payments (Group 1)

Every payment is **two calls**, so the fee is always seen before the PIN:

1. `POST /api/v1/payments/quote`: who, how much, and the fee. Nothing moves. The quote is saved in the database for **5 minutes**.
2. `POST /api/v1/payments/confirm`: the `quote_id` and the PIN. Uses the quote **exactly once**; a second confirm gets `409 quote_used` and nothing moves twice.

| `type` | Who signs in | `to` | Fee (decision D1) | Ledger |
|---|---|---|---|---|
| `cash_in` | agent | customer wallet id, e.g. `01711000001` | free | agent float −amount, customer +amount |
| `send` | customer | wallet id, e.g. `01711000002` | Tk 5 flat | sender −(amount+fee), receiver +amount, `SYS-FEE` +fee |
| `cash_out` | customer | agent code, e.g. `A-01811000001` | 1%, minimum Tk 10 | customer −(amount+fee), agent float +amount, `SYS-FEE` +fee |
| `merchant_pay` | customer | shop code, e.g. `M-01911000001` | free | customer −amount, shop's unsettled takings `MU-` +amount |

Fees live in `backend/lib/wallet/fees.ts` (one place). Amounts are whole taka, Tk 1 to Tk 10,00,000.

### `POST /api/v1/payments/quote`
```json
{ "type": "send", "to": "01711000002", "amount": 500 }
```
`201`:
```json
{
  "quote_id": "6f0c…", "type": "send",
  "to": { "wallet_id": "01711000002", "name": "Tanvir H." },
  "amount": 500, "fee": 5, "fee_rule": "Tk 5 flat", "total": 505,
  "balance_before": 5000, "balance_after": 4495, "enough_balance": true,
  "expires_in": 300, "next": "POST /api/v1/payments/confirm with this quote_id and your PIN"
}
```
The other person's name is masked ("Tanvir H."); shops and agents show their full trading name. Role and city are not returned, and an unknown id and an id of the wrong kind get the same `422` answer, so quotes cannot be used to build a list of customers.

Errors: `403` wrong role for this type · `422` unknown counterparty, paying yourself, bad amount · `429 too_many_quotes` after 30 quote requests in 10 minutes. Every request counts, including ones for ids that do not exist, and the count is kept in the database under a per-account lock (`lookup_gate()`), so parallel requests cannot slip past it.

### `POST /api/v1/payments/confirm`
```json
{ "quote_id": "6f0c…", "pin": "1234" }
```

| Status | Meaning | Body |
|---|---|---|
| `201` | Posted | `{ "txn_id", "status": "success", "type", "amount", "fee", "total", "to", "balance" }` |
| `202` | Held for review (fraud rules, step 4) | same, `status: "held"`, with `rule` |
| `422` | Refused and **recorded**, nothing moved (e.g. not enough balance) | same, `status: "failed"`, `reason`, plus `error.code: "insufficient_balance"` |
| `401 wrong_pin` | PIN wrong. 3 wrong PINs cancel the quote; wrong PINs also count toward the sign-in limits | error |
| `404 quote_not_found` · `409 quote_used` / `quote_cancelled` · `410 quote_expired` | Quote problems | error |

Order of work on confirm: quote checks → PIN (shared wrong-PIN limits) → claim the quote once → mock payment service returns a reference and the amount, which must equal the quote → `wallet_payment()` runs the fraud rules (step 4) and, in the same database step, posts the entries (`<type>_posted`), holds them (`hold_placed`) or records a refusal (`<type>_refused`), always after the `<type>_attempt` audit line.

Channel: `send` is `app` or `web` (header `X-Channel: app`, or the `hb_channel` cookie set by the installed app; default `web`); shop payments are `qr`; cash-in and cash-out are `agent`.

### `GET /api/v1/balance`
Your balance, read from the ledger. Customers `W-`, agents `A-`, merchants `MU-` and `MS-`, sellers `S-`. The ops desk has none (`403 no_wallet`).

### `GET /api/v1/history?limit=50`
Your transactions, newest first (max 200), including refused and held ones. Each row: `txn_id`, `type`, `direction` (`in`/`out`), `counterparty`, `amount`, `fee`, `effect_on_balance` (what it did to your own account: `-505`, `+500`, `0` if refused), `status`, `rule`, `reason`, `channel`, `occurred_at`.

### `GET /api/v1/txn/:id`
One transaction, its **ledger lines** (`total_debit`, `total_credit`, `balanced`) and its **audit trail**. Only the two parties and the ops desk can see it; anyone else gets `404` (the same answer as a missing id).

## Step 4: fraud rules and holds (Group 1)

Every customer payment (`send`, `merchant_pay`, `cash_out`) runs through the wallet rules **inside the database, in the same step that records it**, under a per-wallet lock (`wallet_payment()`, last replaced in `g1_amount_spike.sql`). Two payments sent at the same moment cannot both slip under a limit. Agent cash-in is not checked. Thresholds live in `backend/lib/wallet/rules.ts`. The send limits (Tk 25,000 a day, Tk 3,00,000 a month) are set by the PM; the other thresholds are decided too (decision D6).

| Rule | Applies to | Condition | Action | Confirm returns | Audit |
|---|---|---|---|---|---|
| `daily_send_limit` | send | Today's (Bangladesh day) successful + held sends + this amount > **Tk 25,000** (full tier) or **Tk 5,000** (basic tier) | Refuse; nothing moves | `422`, `rule: "daily_send_limit"`, `error.code: "daily_send_limit"` | `send_refused` with the rule |
| `monthly_send_limit` | send | This calendar month's (Bangladesh) successful + held sends + this amount > **Tk 3,00,000** (every tier) | Refuse; nothing moves | `422`, `rule: "monthly_send_limit"` | `send_refused` with the rule |
| `velocity` | send, merchant pay, cash-out | **5** payment attempts (any outcome) by this wallet in the last **10 minutes**: the next is held | Hold; entries stored, balance unchanged | `202`, `status: "held"`, `rule: "velocity"` | `hold_placed` with the rule |
| `cashout_after_cashin` | cash-out | Amount > **Tk 5,000**, a cash-in of at least **Tk 10,000** to this wallet today, and the device was first seen today | Hold | `202`, `rule: "cashout_after_cashin"` | `hold_placed` with the rule |
| `amount_spike` | send, merchant pay, cash-out | Amount **Tk 5,000 or more** and **over 3×** this wallet's average successful payment in the **last 7 days**, counted only when it made **3 or more** payments in those days | Hold | `202`, `rule: "amount_spike"` | `hold_placed` with the rule; detail e.g. `Tk 6000 is 12.0x this wallet's 7-day average of Tk 500 (3 payments)` |

Rules run in that order and the first one that fires decides. If none fires, the payment posts; if a balance would go below zero it is refused with no rule (`422 insufficient_balance`).

### Ops desk: review held payments (admin only)

| Method and path | Does | Returns |
|---|---|---|
| `GET /api/v1/ops/holds` | Every held payment, oldest first: who, to whom, amount, fee, `rule`, `why` (from the `hold_placed` audit line) and `entries_if_released` | `{ count, holds: [...] }` |
| `POST /api/v1/ops/holds/:id/release` | Posts the stored entries now (balances are checked again), marks `success`, audit `hold_released` | `200 { txn_id, status: "success", decision: "released" }` |
| `POST /api/v1/ops/holds/:id/reject` | Optional body `{ "note": "why" }`. Marks `failed`, posts nothing, audit `hold_rejected` | `200 { txn_id, status: "failed", decision: "rejected" }` |

Errors: `404 txn_not_found` · `409 not_held` (someone already decided it) · `409 cannot_release` (a balance would go below zero now; it stays held). A released or rejected payment keeps its `rule_name`, so the dashboard can count how each rule's holds were decided.

## Step 5: seed history and export

### Full reset with history: `npm run seed -- --reset`
**Wipes every user, transaction, ledger line and audit line** in the database from `.env.local` (through `seed_reset()`, which needs the phrase `reset hatbazar test data` and is callable only with the service-role key), then:

1. creates the test people from step 2 and their agents' float, dated the day before the history;
2. replays **21 days ending yesterday** in time order through `wallet_payment()`, the same function the API uses, so the real rules decide every row (sends on app and web, shop payments, cash-in and cash-out at agents, some refused for balance);
3. plants scenarios so each rule fires: three velocity bursts (held), two daily-limit refusals plus one basic-tier refusal, two `cashout_after_cashin` holds from a new phone, two `amount_spike` payments (a Tk 7,500 shop payment and a Tk 12,000 send), Group 2's settlements (the evening job on about 4 nights in 5, three shops pressing Settle now, one refused with nothing to settle, plus extra QR payments every day), one cash-out larger than the balance;
   Groups 3 + 4 (`backend/scripts/seed/store.ts`, `bazar.ts`, through `backend/scripts/seed/orders.ts`): Store orders (12-15 a day) and Bazar orders (7-10 a day) placed, paid on Test MFS (some declined or short → `amount_mismatch`, some never paid and cancelled), captured, packed, sent and delivered (Bazar: the seller packs and sends, the buyer confirms, escrow released), a few refunded before or after delivery or cancelled; planted `checkout_velocity` holds (one released, one left on the holds desk) and `high_cod` holds on the cane armchair (released or rejected by the ops desk). Seed only: the stock starts 300 higher so 21 days of orders do not sell out (the gur and the mosquito net keep their Postman values);
4. the ops desk releases the two oldest holds and rejects the third; the rest stay on the holds page.

A fixed random seed (`mulberry32(20261129)`) means every reset gives the same rows and the same transaction ids. Without `--reset` it only says what it would do. Postman test users disappear in a reset; run folder 1 again afterwards.

Past dates come from an optional `created_at` field in the transaction that **only seed scripts set**; the API never passes it, so live payments always use the database clock. Ledger lines keep their real posting time.

### Export
One CSV for the whole site, one row per transaction (agents' opening float left out), oldest first. It reads only the `transactions` table: no name, phone number, wallet id, device, PIN, code, NID or card number.

| Method and path | Who | Returns |
|---|---|---|
| `GET /export/transactions.csv` | Ops desk session, or `?key=<EXPORT_KEY>` | The live CSV: `txn_id, occurred_at, product_line, city, channel, method, txn_type, amount_tk, fee_tk, delivery_tk, status, rule_name, merchant_code, order_id, order_status` |
| `GET /export/data_dictionary.csv` | same | Column, type, allowed values, blank?, used for |
| `GET /export/data_dictionary.md` | same | The same dictionary as a Markdown table |

- Anyone else gets `401` (signed out, no key) or `403` (wrong key, or signed in but not the ops desk).
- `EXPORT_KEY` is a random string of at least 24 characters in `.env.local` and on Vercel. Without it, only the ops desk session works. A Google Sheet reads the file with `=IMPORTDATA("https://<site>/export/transactions.csv?key=<EXPORT_KEY>")`; Looker Studio connects to the Sheet. Keep the key out of the repository and out of anything you hand in.
- `occurred_at` is ISO 8601 in Bangladesh time (`+06:00`). `rule_name` stays on a released (`success`) or rejected (`failed`) hold.
- `npm run export` writes the same three files into `backend/exports/` (not committed) and writes an `export_written` audit line. Each group filters the file to its own `product_line` before handing it in.

## Step 6: ops desk reads (core)

Ops desk only (`01511000001`): signed out gets `401`, any other role `403`. All are read-only, except that opening the KYC list writes a `kyc_viewed` audit line. Filters go in the query string. A filter that is not listed, or a bad value, gets `422 validation` with one entry per filter in `fields`, so a typo is never silently ignored. Dates are Bangladesh days (`YYYY-MM-DD`); `to` includes the whole day.

### `GET /api/v1/ops/transactions`
Every transaction on the site, newest first, with both parties (wallet id, name, role).

| Filter | Values |
|---|---|
| `status` | `success`, `failed`, `held` |
| `product_line` | `wallet`, `merchant`, `shop`, `market` |
| `txn_type`, `rule` | e.g. `cash_out`, `velocity` |
| `city`, `channel`, `method` | as in the export |
| `wallet` | a wallet id on either side |
| `from`, `to` | `2026-11-20` |
| `limit`, `offset` | page size 1-200 (default 50), start row |

Returns `{ total, limit, offset, rows: [{ txn_id, occurred_at, product_line, type, from, to, amount, fee, delivery, status, rule, reason, channel, method, city, merchant_code, order_id, reviewed_at }] }`. `total` counts every match, so the next page is `offset + limit`. Agents' float rows are included here (they are left out of the export). `reviewed_at` is when a hold was released or rejected. For the ledger lines of one row, open `GET /api/v1/txn/:id`.

### `GET /api/v1/ops/audit`
Searches the append-only audit log, newest first. Filters: `actor` (a wallet id, or `seed`), `action` (e.g. `hold_placed`, `login_ok`, `kyc_viewed`), `txn_id`, `order_id`, `rule`, `q` (text in the detail, up to 60 characters; `%` and `_` match literally), `from`, `to`, `limit`, `offset`. Returns `{ total, limit, offset, rows: [{ id, at, actor, action, txn_id, order_id, rule, detail }] }`.

### `GET /api/v1/ops/kyc`
The KYC screen: each user with their e-KYC result from the vault. Filters: `match` (`match`, `partial`, or `missing` for no vault record), `role`, `tier`, `wallet`. Returns `{ count, summary: { match, partial, missing }, rows: [{ wallet_id, name, role, city, tier, masked_id, opened_at, match_result, sanction_clear, checked_at }] }`.
- Never the NID or its fingerprint: the vault function `kyc_list()` does not return the fingerprint, and the only id shown is the masked one (`****-****-6789`).
- People refused by the sanction check never get an account, so they are not on this list. Their attempts are in the audit log as `kyc_refused`.
- Each opening writes `kyc_viewed` (who, how many rows, which filters), because this is the one screen that reads the vault.

### `GET /api/v1/ops/trial-balance`
The trial balance. Each account's balance (credits minus debits, from `ledger_entries`) goes in the credit column when positive and the debit column when negative, and the two columns must total the same. Returns `{ balanced, totals: { debit, credit }, ledger: { total_debit, total_credit, lines }, by_kind: [{ kind, accounts, debit, credit }], accounts: [{ code, name, kind, debit, credit }] }`. Zero accounts are left out; add `?all=1` to list them. `balanced` is true only when both the columns and the raw ledger lines agree. `GET /api/v1/admin/balances` (step 2) stays as the simple list of balances.

## Step 7: merchant QR and settlement (Group 2)

Customers already pay shops through step 3 (`type: "merchant_pay"`, `to: "M-01911000001"`, free for the customer). The money lands in the shop's **unsettled takings** (`MU-<wallet>`). A held payment (e.g. `velocity`) never reaches the takings until the ops desk releases it. This step adds what the shop does with its takings. Sign in as a merchant (`01911000001`–`01911000004`, PIN `1234`); other roles get `403`.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/merchant/today` | — | `{ merchant_code, today: { since, payments, takings, held }, balances: { unsettled, settled }, last_settlement, recent: [{ txn_id, amount, status, rule, from: "Tanvir H.", channel, occurred_at }] }`. Today = since 00:00 Bangladesh time. `takings` counts successful payments only; `held` counts today's held ones |
| `GET /api/v1/merchant/qr?amount=120&format=svg` | — | The "show this to pay" QR. JSON by default: `{ merchant_code, name, amount, note, payload, svg }`. `payload` is a link to the site's pay page, e.g. `https://<site>/pay?to=M-01911000001&amount=120`: only the shop code (and the optional amount), never a name or balance. `format=svg` returns the image itself (`image/svg+xml`) for printing. Scanning it cannot take money: the customer still sees the fee and enters the PIN |
| `GET /api/v1/merchant/settle` | — | **Settle now, step 1**: `{ can_settle, amount, fee, net, settled }`, the whole unsettled amount, the fee and what reaches the settled balance. `can_settle: false` with "No unsettled takings." when there is nothing |
| `POST /api/v1/merchant/settle` | `{ "amount": 3460, "pin": "1234" }` | **Step 2**: settles exactly the amount shown in step 1. `201 { status, txn_id, amount, fee, net, balances }`. `401` wrong PIN (the same wrong-PIN limits as payments) · `409 settle_changed` when less is unsettled now than `amount` · `422 nothing_to_settle` |
| `POST /api/v1/ops/settle-all` | — | Ops desk only. Settles every shop with unsettled takings, in full: `{ shops, total, fees, settled: [{ merchant_code, txn_id, amount, fee, net }] }` |
| `GET /api/cron/settle` | — | The evening job (21:30 Bangladesh time, `vercel.json`). Same as settle-all, run by Vercel Cron with `Authorization: Bearer <CRON_SECRET>`; anyone else gets `401` |

**Settlement posting** (`settle_merchant()` in `g2_settlement.sql`, one database step under a per-shop lock): debit `MU-<shop>` amount · credit `MS-<shop>` amount − fee · credit `SYS-FEE` fee. The fee is **1% of the amount, rounded to the taka** (Tk 3,460 → Tk 35; `backend/lib/merchant/fees.ts`, decision D3). A fee that rounds to Tk 0 posts no `SYS-FEE` line. The row is `product_line: merchant`, `txn_type: settlement`, `fee_tk` = the fee, so the export's fee revenue includes it. Audit: `settlement_posted` (who, amount, fee, net), or `settlement_refused` when there is nothing to settle (no transaction row). Settlement can only move money between a shop's own two accounts.

`GET /api/v1/balance` for a merchant returns both accounts (`MU-` unsettled, `MS-` settled). `GET /api/v1/fees` now has `products.merchant` with the settlement fee.

## Step 8: catalogue and bag (Groups 3 + 4, part 1)

Two shops share one catalogue: the **Hatbazar Store** (`store: "shop"`, sold by Hatbazar, Group 3) and the **Bazar** (`store: "market"`, each item from a seller, Group 4). The fictional catalogue (13 Store items, 12 Bazar items from the four test sellers) comes from `npm run seed:basics` or the full seed. After a fresh load the ids are fixed: **1** Sylhet garden tea · **6** Khejur gur (only 3 left) · **13** mosquito net (sold out) · **14** Tangail cotton saree (`S-01611000001`) · **17** Shotoronji rug (`S-01611000002`) · **24** cane armchair Tk 6,500.

### Browse (public, no sign-in)

| Method and path | Returns |
|---|---|
| `GET /api/v1/catalogue?store=shop&q=tea&category=Grocery&seller=S-01611000001&in_stock=1&limit=50&offset=0` | `{ total, limit, offset, categories, rows: [{ id, store, store_name, name, bn, blurb, category, price, unit, stock, stock_note, seller }] }`. All filters optional. `q` searches name, Bangla word, blurb and category (letters, numbers, spaces; up to 40). `stock_note` is `"Sold out"`, `"Only 3 left"` (5 or fewer) or `null`. `seller` is `{ seller_code: "S-…", name, city }` on Bazar items, `null` on Store items |
| `GET /api/v1/catalogue/:id` | One product on sale, same shape. `404 product_not_found` if missing or taken down |

### The bag (customers only)

A shopper has **two bags**, one per shop; each product goes into its own shop's bag. **A Bazar bag holds one seller's items** (each Bazar order goes to one seller). Up to 20 of one item. Stock is checked when you add, but only reserved at checkout (part 2). Prices are today's catalogue prices; delivery and the total are worked out at checkout from the database.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/bag?store=shop` | — | `{ shop: Bag, market: Bag }` (or one with `store`). `Bag` = `{ store, store_name, seller, lines: [{ product_id, name, bn, unit, price, qty, line_total, stock_note, problem }], items, subtotal, ready_for_checkout }`. `problem` explains a line that must change before checkout (taken down, or the stock fell below the quantity) |
| `POST /api/v1/bag` | `{ "product_id": 1, "qty": 2 }` (`qty` 1-20, default 1) | Adds to the line (quantities add up). Returns `{ changed, <store>: Bag }`. `404 product_not_found` · `409 bag_other_seller` ("Your Bazar bag holds items from Tangail Taant Ghar…") · `422 not_enough_stock` ("Only 3 left." / "Sold out.") · `422 qty_limit` |
| `PATCH /api/v1/bag/:product_id` | `{ "qty": 5 }` (0 removes) | Sets the line. Same errors |
| `DELETE /api/v1/bag?store=market` | — | Empties that bag (both without `store`) |

All bag changes go through `bag_set()` in the database under a per-shopper lock, so two quick taps cannot get round the stock, the 20-per-line cap or the one-seller rule.

## Step 9: checkout and Test MFS (Groups 3 + 4, part 2)

Customers only. **The server prices every order from the database**; the client only says which bag, how to pay, where to deliver. Charges (`backend/lib/shop/fees.ts`, decisions D4 and D5): delivery **Tk 60 in Dhaka, Tk 120 elsewhere**; cash-on-delivery charge **Tk 20**; Bazar commission **5%** of the item total, recorded on the order and taken from the seller at release (part 4). `GET /api/v1/fees` shows them under `shop_and_bazar`.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/checkout?store=shop&method=mfs&city=Dhaka` | — | The bag priced before ordering: `{ lines, subtotal, delivery, cod_fee, total, wallet, can_place, problems }`. `method` is `mfs`, `hatpay` or `cod` (default `mfs`); `city` defaults to your own city. For `hatpay`, `wallet` is `{ pay_from, balance, balance_after, enough_balance }` from the ledger, and too little balance is listed in `problems`; otherwise `wallet` is `null` |
| `POST /api/v1/orders` | `{ "store": "shop", "method": "mfs", "city": "Dhaka", "address": "House 12, Road 3, Mirpur 10" }` | `201 { order, payment, next }`. One database step (`place_order()`): prices the order, **reserves the stock**, copies the items, empties that bag. **MFS** → `pending_payment` and a Test MFS `payment` for the total. **HatPay** → `pending_payment` and `hatpay` (what to confirm with the PIN, step 9b); `422 insufficient_balance` and nothing is ordered if the wallet holds less than the total. **COD** → `placed`, no payment (the money posts when the courier collects, part 3). `422 bag_empty` · `422 not_enough_stock` / `not_on_sale` (the bag changed since you looked) |
| `GET /api/v1/orders?store=shop` | — | Your orders, newest first |
| `GET /api/v1/orders/:id` | — | `{ order fields, items, history, payments, transactions }`. The buyer, the order's seller or the ops desk; anyone else `404` |
| `POST /api/v1/orders/:id/pay` | — | `201`: a new Test MFS payment for an MFS order still `pending_payment` (after a decline or a short payment). A HatPay order `409 pay_with_hatpay`; `409` otherwise |
| `POST /api/v1/orders/:id/capture` | `{ "payment_id": "PAY7KX2A" }` | **The only way an MFS order becomes paid.** The server looks the payment up itself (`capture_payment()`) and records a `checkout` transaction. `200` paid: the ledger posts and the order is `paid`. `422 payment_declined` or `422 amount_mismatch` (approved ≠ order total): a failed checkout row, nothing posted, the order still waits, pay again. `409 payment_used` (each payment counts once) · `409 payment_not_decided` · `409 order_not_payable` |

### Test MFS (the mock MFS provider)

It keeps its own `payments` table, as an outside provider would. Driven from Postman instead of a page. Test credentials: MFS number **`01700000000`**, PIN **`1111`**.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/mock-mfs/payments/:id` | — | What the payment page shows: pay to (Hatbazar Store / Bazar escrow), amount, status. The payer only |
| `POST /api/mock-mfs/payments/:id/pay` | `{ "msisdn": "01700000000", "pin": "1111", "mode": "normal" }` | Approves or declines once. **Test switch** `mode`: `normal` approves the full amount, `short` approves **Tk 100 less** (shows `amount_mismatch`), `decline` declines. Returns the status and where to return: `POST /api/v1/orders/:id/capture` with only the payment id. Wrong number or PIN `401`; already decided `409` |

**Postings** when a payment is captured: Store: debit `MFS-CLR` total · credit `SHOP-REV` goods · credit `SHOP-DLV` delivery. Bazar: debit `MFS-CLR` total · credit `ESCROW` total (the seller gets nothing until delivery). The `checkout` row has `product_line` `shop` or `market`, the delivery in `delivery`, the payment id in `provider_ref`, and the order number; the export's `order_status` column now shows the order's current status. Audit: `order_placed`, then `payment_validated` + `order_paid`, or `payment_failed` / `payment_rejected` (rule `amount_mismatch`).

## Step 9b: pay from the HatPay wallet (Groups 3 + 4, part 7)

The third way to pay, next to Test MFS and cash on delivery: the buyer's **own HatPay wallet** (`W-<wallet>`), confirmed with their **HatPay PIN**. Free to the buyer; no Test MFS, no `payments` row, `MFS-CLR` untouched. Two screens, as for every wallet payment (hard rule 9): the checkout shows the fee and total, then the PIN step.

| Method and path | Body | Returns |
|---|---|---|
| `POST /api/v1/orders` | `{ "store": "shop", "method": "hatpay", "city": "Dhaka", "address": "House 12, Road 3, Mirpur 10" }` | `201 { order, payment: null, hatpay: { order_id, store, pay_to, amount, fee: 0, pay_from, balance, balance_after, enough_balance, confirm_on, then_pay }, next }`. The order is `pending_payment`, stock reserved, bag emptied. `422 insufficient_balance` (nothing ordered) if the wallet holds less than the total |
| `GET /api/v1/orders/:id/hatpay` | — | The confirm screen: `{ order_id, store, pay_to, amount, fee, pay_from, balance, balance_after, enough_balance, status, payable }`. Nothing moves. Not your order `404`; not a HatPay order `409 not_hatpay` |
| `POST /api/v1/orders/:id/hatpay` | `{ "pin": "1234" }` | **The only way a HatPay order becomes paid** (`pay_order_hatpay()`). The PIN is checked first, under the same wrong-PIN limits as sign-in: `401 wrong_pin` (nothing recorded), `429 too_many_attempts`. Then, in one database step under the wallet's per-payer lock: `200` paid (`{ status, txn_id, order_status: "paid", amount, balance }`); `202` held (`checkout_velocity`, nothing taken yet); `422 insufficient_balance` (a failed checkout row, nothing taken, the order still waits: add money and pay again, or cancel). `409 order_not_payable` if it is not waiting for payment |

**Postings** when it is paid: Store: debit `W-<buyer>` total · credit `SHOP-REV` goods · credit `SHOP-DLV` delivery. Bazar: debit `W-<buyer>` total · credit `ESCROW` total (the seller is paid on delivery, exactly as for MFS). The `checkout` row has `method: hatpay`, the device, and no `provider_ref`. Audit: `order_placed`, then `checkout_attempt` followed by `checkout_posted` + `order_paid`, `checkout_refused` (not enough balance) or `hold_placed` (rule `checkout_velocity`). The payment shows in the buyer's `GET /api/v1/history` with its effect on the balance; a refund shows as money in.

Delivery, cancel and refund work as for MFS orders (step 10); a refund goes back to the wallet instead of through the MFS. The wallet's own rules (`velocity`, `amount_spike`, step 4) count wallet payments only and do not see shop checkouts; the shop's `checkout_velocity` counts HatPay attempts and Test MFS payments together (step 12).

## Step 10: order states, delivery, cancel and refund (Groups 3 + 4, part 3)

An order moves one step at a time: **`paid` (MFS or HatPay) or `placed` (COD) → `packed` → `out_for_delivery` → `delivered`**, plus `cancelled` and `refunded`. Each move writes an `order_events` line and an `order_<status>` audit line. The rules live in the database (`advance_order()`, `cancel_order()`, `refund_order()`, `g3_order_states.sql`).

| Move | Store (Group 3) | Bazar (Group 4) |
|---|---|---|
| → packed, → out_for_delivery | ops desk | the order's seller, or the ops desk |
| → delivered | ops desk | **the buyer** ("I received it"), or the ops desk. **Never the seller** |
| cancel | buyer (waiting for payment, or COD placed); ops desk (also COD packed / out for delivery) | same |
| refund | ops desk | ops desk |

| Method and path | Body | Who | Returns |
|---|---|---|---|
| `POST /api/v1/orders/:id/advance` | `{ "to": "packed" }` (`packed`, `out_for_delivery`, `delivered`) | ops desk; Bazar seller (own order, not delivered) | `{ order_id, status, txn_id, order }`. `409 bad_move` names the next step; seller → delivered `403`; another seller's or a Store order `404` |
| `POST /api/v1/orders/:id/received` | — | the buyer, Bazar order out for delivery | Delivered; escrow goes to the seller. Store order `409 not_bazar` |
| `POST /api/v1/orders/:id/cancel` | `{ "reason": "…" }` (optional) | buyer, ops desk | Only while **no money has moved**; the stock goes back. A paid order `409 cannot_cancel` ("the ops desk refunds it instead") |
| `POST /api/v1/orders/:id/refund` | `{ "reason": "damaged in transit" }` (required) | ops desk | Once money has moved (MFS or HatPay paid or later, COD delivered). Posts the reverse, the money goes back through the MFS (to the buyer's wallet for a HatPay order), the stock goes back. A COD order not yet delivered `409` ("cancel it instead") |
| `GET /api/v1/ops/orders?store=shop&status=paid&method=cod` | — | ops desk | Every order, newest first, with buyer and seller, paged (`limit`, `offset`) |

**Postings on delivery** (`txn_type` in the export):

| Order | `txn_type` | Debit | Credit | `fee_tk` |
|---|---|---|---|---|
| Store, MFS or HatPay | — (already posted at checkout) | | | |
| Store, COD | `cod_collected` | `COD-CLR` total | `SHOP-REV` goods, `SHOP-DLV` delivery, `SYS-FEE` COD charge | COD charge |
| Bazar, MFS or HatPay | `escrow_release` | `ESCROW` total | `S-<seller>` goods − commission, `SYS-FEE` commission, `MKT-DLV` delivery | commission |
| Bazar, COD | `cod_collected` | `COD-CLR` total | `S-<seller>` goods − commission, `SYS-FEE` commission + COD charge, `MKT-DLV` delivery | commission + COD charge |

**Refund** (`txn_type: refund`, credit `MFS-CLR` total, or `W-<buyer>` total for a HatPay order; `fee_tk` = minus the fee earned on the order): Store: debit `SHOP-REV`, `SHOP-DLV`, `SYS-FEE` (COD charge). Bazar before delivery: debit `ESCROW` (the seller never had it). Bazar after delivery: debit `S-<seller>`, `SYS-FEE`, `MKT-DLV`.

**Reconciliation** that now holds: the `ESCROW` balance equals the total of Bazar MFS and HatPay orders that are paid, packed or out for delivery (tested).

## Step 11: seller desk and listings (Group 4, part 4)

Sellers only (`01611000001`–`01611000004`, PIN `1234`); everyone else `403`. A seller sees and changes **only their own** listings and orders; another seller's listing answers `404`.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/seller/desk` | — | `{ seller_code, money: { owed_to_you, waiting_in_escrow: { orders, your_share, buyers_paid }, cod_to_collect: { orders, your_share } }, orders: { to_pack, to_send, out_for_delivery, delivered, … }, listings: { on_sale, sold_out, taken_down } }`. `owed_to_you` is the `S-<wallet>` ledger balance (credited when a delivery releases escrow or the courier's cash) |
| `GET /api/v1/seller/orders?status=paid` | — | Your orders, newest first: items, `deliver_to` (city, address), buyer's shortened name, `item_total`, `commission`, `your_share`, `your_next_step`. Move them with `POST /api/v1/orders/:id/advance` (step 10) |
| `GET /api/v1/seller/listings` | — | All your listings, including taken down (`on_sale: false`) |
| `POST /api/v1/seller/listings` | `{ "name": "Jamdani saree", "bn": "জামদানি", "blurb": "…", "category": "Textiles", "price": 7500, "unit": "each", "stock": 3 }` | `201`, on sale in the Bazar straight away. Audit `listing_added` |
| `PATCH /api/v1/seller/listings/:id` | any of `name`, `bn`, `blurb`, `category`, `price`, `unit`, `active`, `add_stock` | The listing and `changed` (before → after). **Stock changes only through `add_stock`** (negative removes; one database step, `restock_product()`, so it cannot overwrite a checkout reserving stock at the same moment); below zero `422 stock_below_zero`. A price change applies to new checkouts; placed orders keep their price. Audit `listing_updated` / `listing_taken_down` / `listing_back_on_sale` |
| `DELETE /api/v1/seller/listings/:id` | — | Takes it down (`active: false`): gone from the catalogue and bags can no longer check it out, but kept for old orders. `PATCH { "active": true }` puts it back |

## Step 12: shop rules (Groups 3 + 4, part 5)

Thresholds live in `backend/lib/shop/rules.ts` (decision D6); the database applies them in the same step that records the order or the payment. `GET /api/v1/fees` lists them under `shop_and_bazar.rules`.

| Rule | Applies to | Condition | Action | Where you see it |
|---|---|---|---|---|
| `amount_mismatch` | MFS checkout | The payment service approved a different amount from the order total | **Refuse**: failed checkout row, nothing taken, pay again (since step 9) | capture `422` |
| `checkout_velocity` | MFS and HatPay checkout | The buyer made **5 or more other payment attempts** (Test MFS payments created and HatPay checkout attempts, counted together) in the **10 minutes** before this one | **Hold**: a held `checkout` row with its entries stored; the order is `held` | capture or `POST /api/v1/orders/:id/hatpay` `202`, `rule: "checkout_velocity"` |
| `high_cod` | cash-on-delivery order | Order total **above Tk 5,000** | **Hold**: the order is `held` (stock reserved) and a held `checkout` row (method `cod`, no ledger entries: the cash posts at delivery) | `POST /api/v1/orders` `202` |

Each hold writes `hold_placed` with the rule. **The ops desk reviews shop holds on the same holds desk as wallet holds** (`GET /api/v1/ops/holds`, which now shows `order_id`):

- `POST /api/v1/ops/holds/:txn_id/release` → `checkout_velocity`: the stored entries post and the order is `paid` (for HatPay, the wallet is debited only now; if it no longer holds enough, the release is refused with `409 cannot_release`). `high_cod`: nothing posts (no money yet) and the order is `placed`; the row's status becomes `success`, its rule kept.
- `POST /api/v1/ops/holds/:txn_id/reject` → the row is `failed`, nothing posts, the order is `cancelled` and its stock goes back.

A held order cannot move, be cancelled by the buyer or be refunded; the ops desk decides it on the holds desk. In the export, a `high_cod` row is the only `checkout` row with `method: cod`; it carries no money (count COD money from `cod_collected`).

## Step 13: reconciliation (core)

`GET /api/v1/ops/reconciliation` (ops desk only) checks, in one database snapshot, that the ledger, the transactions, the orders and the payments agree. Read-only (`reconciliation()`, `core_reconciliation.sql`). Returns `{ checked_at, all_ok, checks: [{ check, ok, what, expected, actual, problems }] }`; `problems` lists up to 20 rows that disagree (an order number, a seller, a shop). Use it for the PDF's money-flow and reconciliation pages (3-5).

| Check | What must hold |
|---|---|
| `trial_balance` | Total debits = total credits |
| `fee_income` | `SYS-FEE` = sum of `fee_tk` on successful transactions (refunds count negative), so the dashboard's fee revenue is the ledger's |
| `mfs_clearing` | `MFS-CLR` = refunds paid back through the MFS − MFS checkouts collected (HatPay orders never touch it) |
| `payments_match` | Every paid MFS or HatPay order has exactly one successful checkout for its total and the order points at it; for MFS its Test MFS payment was approved for exactly that total and captured once, for HatPay the checkout debited exactly that total from the buyer's own wallet; never-paid orders have none ("payments match orders") |
| `escrow` | `ESCROW` = totals of Bazar MFS and HatPay orders paid, packed or out for delivery |
| `seller_payable` | Each `S-<seller>` = goods − commission of their delivered orders |
| `store_revenue` | `SHOP-REV` / `SHOP-DLV` = goods / delivery of Store orders sold (MFS or HatPay paid or later, COD delivered) |
| `bazar_delivery` | `MKT-DLV` = delivery of delivered Bazar orders |
| `cod_clearing` | `COD-CLR` = − totals of COD orders the courier collected |
| `merchant_takings` | Each `MU-<shop>` = its successful shop payments − its settlements |

## Testing with Postman

1. `npm run dev` (needs `.env.local` with the Supabase URL and secret key).
2. Postman → **Import** → `backend/postman/hatbazar.postman_collection.json`.
3. Run the folders in order (**0. Health**, **1. Auth**, **2. Admin setup** after `npm run seed:basics`, **3. Wallet payments**, **4. Fraud rules and holds**, **5. Export**, **6. Ops desk**, **7. Merchant QR and settlement**, **8. Catalogue and bag**, **9. Checkout and Test MFS**, **10. Order states, cancel and refund**, **11. Seller desk and listings**, **12. Shop rules**, **13. Reconciliation**), or use **Run collection**. Folder 12 uses customer `01711000003`, so its six payment attempts do not hold folder 9's checkouts. Folder 10 continues with the orders folder 9 made, so run 9 first. Run folder 3 before folder 7 so the shop has takings to settle. For the last request in folder 5, set the `exportKey` variable to your `EXPORT_KEY`. Folder 3 saves `quoteId` and `txnId` for the next request automatically. The login request saves the code into the `otp` variable for you.
4. Change the collection variable `walletId` to register a fresh wallet (e.g. `01799000002`).
5. Folder **1b** checks that bad requests are refused.

## Code map

| File | Role |
|---|---|
| `app/(backend)/api/v1/health/route.ts` | Health check |
| `app/(backend)/api/v1/auth/*/route.ts`, `app/(backend)/api/v1/me/route.ts` | Auth endpoints |
| `backend/lib/core/auth.ts` | Register, PIN step, code step, logout |
| `backend/lib/core/session.ts` | Encrypted session cookie, device id |
| `backend/lib/core/http.ts` | `handle()`, `ok()`, `readJson()`, error shape |
| `backend/lib/core/schemas.ts` | Request validation (zod) |
| `backend/lib/core/crypto.ts`, `backend/lib/core/kyc.ts` | Hashing and mock e-KYC (unit-tested) |
| `backend/lib/core/audit.ts` | Audit log writer |
| `backend/supabase/migrations/*_core_auth.sql` | `register_user()`, `ledger_totals()` |
| `app/(backend)/api/v1/admin/*/route.ts`, `backend/lib/core/admin.ts` | Admin endpoints |
| `backend/lib/core/users.ts`, `backend/lib/core/record.ts` | Create users, issue float, record transactions (shared with the seed script) |
| `backend/scripts/seed/basics.ts` | `npm run seed:basics` |
| `app/(backend)/api/v1/payments/*`, `backend/lib/wallet/payments.ts` | Quote and confirm (Group 1) |
| `backend/lib/wallet/fees.ts`, `backend/lib/wallet/postings.ts` | Fees, ledger entries, export fields per payment type (unit-tested) |
| `app/(backend)/api/v1/balance`, `/history`, `/txn/[id]`, `backend/lib/core/ledger-read.ts` | Balance, history, transaction detail |
| `backend/lib/core/mock-mfs.ts` | Mock payment service |
| `app/(backend)/api/v1/fees/route.ts` | Public fees, limits and rules |
| `backend/lib/core/log.ts` | Safe server logging: error name, code, message only (never request bodies or database row contents) |
| `backend/supabase/migrations/*_g1_payment_quotes.sql` | `payment_quotes`, `claim_quote()` |
| `backend/supabase/migrations/*_g1_lookup_gate.sql` | `lookup_attempts`, `lookup_gate()` |
| `backend/lib/wallet/rules.ts` | Fraud-rule thresholds (one place) |
| `app/(backend)/api/v1/ops/holds/*`, `backend/lib/core/holds.ts` | Hold review for the ops desk |
| `backend/supabase/migrations/*_g1_amount_spike.sql` | Rule 4 `amount_spike` (re-creates `wallet_payment()`) |
| `backend/supabase/migrations/*_g1_wallet_rules.sql` | `wallet_payment()` (rules + posting), `release_hold()`, `reject_hold()`, `dhaka_day_start()`, `dhaka_month_start()` |
| `backend/supabase/migrations/*_core_record_transaction.sql` | `record_transaction()` |
| `backend/supabase/migrations/*_core_auth_hardening.sql` | `otp_issue()`, `otp_attempt()`, `pin_gate()`, `pin_ok()`, `login_failures` table |
| `backend/supabase/migrations/*_core_seed_support.sql` | Seed-only `created_at` in `record_transaction()` and `wallet_payment()`, `seed_reset()` |
| `backend/scripts/seed/index.ts`, `backend/scripts/seed/people.ts`, `backend/scripts/seed/wallet.ts` | `npm run seed -- --reset`: people, 21 days of history, Group 1's planted scenarios |
| `backend/lib/core/export.ts`, `backend/lib/core/export-access.ts`, `app/(backend)/export/[file]/route.ts`, `backend/scripts/export.ts` | Export rows, dictionary, access check, `/export/*`, `npm run export` |
| `app/(backend)/api/v1/ops/{transactions,audit,kyc,trial-balance}/route.ts`, `backend/lib/core/ops.ts` | Ops desk reads (step 6) |
| `app/(backend)/api/v1/merchant/{today,qr,settle}/route.ts`, `backend/lib/merchant/desk.ts` | Merchant desk (step 7, Group 2) |
| `backend/lib/merchant/settlement.ts`, `app/(backend)/api/v1/ops/settle-all`, `app/(backend)/api/cron/settle`, `vercel.json` | Settle one shop, all shops, the evening job |
| `backend/lib/merchant/fees.ts`, `backend/lib/merchant/qr.ts` | Settlement fee, QR link and SVG (unit-tested) |
| `backend/supabase/migrations/*_g2_settlement.sql` | `settle_merchant()` |
| `backend/scripts/seed/merchant.ts` | Group 2's seed scenarios (QR payments, settlements) |
| `backend/scripts/seed/store.ts`, `backend/scripts/seed/bazar.ts`, `backend/scripts/seed/orders.ts` | Groups 3-4's seed scenarios (orders through checkout, payment, delivery, refunds, shop rules) |
| `backend/supabase/migrations/*_g3_catalogue_bag.sql` | `products`, `cart_items`, `bag_set()`; `seed_reset()` also empties them |
| `backend/lib/shop/catalogue.ts`, `backend/lib/shop/bag.ts`, `app/(backend)/api/v1/catalogue/*`, `app/(backend)/api/v1/bag/*` | Catalogue and bag (step 8, Groups 3 + 4) |
| `backend/scripts/seed/catalogue.ts` | The fictional catalogue (REFERENCE.md 2.6) |
| `backend/supabase/migrations/*_g3_checkout.sql` | `orders`, `order_items`, `order_events`, `payments`, `place_order()`, `capture_payment()` |
| `backend/lib/shop/fees.ts` | Delivery, COD charge, Bazar commission (one place) |
| `backend/lib/shop/checkout.ts`, `backend/lib/shop/orders.ts`, `app/(backend)/api/v1/checkout`, `app/(backend)/api/v1/orders/*` | Checkout, orders, capture (step 9) |
| `backend/lib/shop/mock-pay.ts`, `app/(backend)/api/mock-mfs/payments/*` | Test MFS, the mock MFS provider (test switch) |
| `backend/supabase/migrations/*_g3_order_states.sql` | `advance_order()`, `cancel_order()`, `refund_order()` |
| `backend/lib/shop/fulfilment.ts`, `app/(backend)/api/v1/orders/[id]/{advance,received,cancel,refund}`, `app/(backend)/api/v1/ops/orders` | Order states, delivery postings, cancel, refund (step 10) |
| `backend/supabase/migrations/*_g4_seller_listings.sql`, `backend/lib/bazar/seller.ts`, `app/(backend)/api/v1/seller/*` | Seller desk and listings (step 11) |
| `backend/supabase/migrations/*_core_reconciliation.sql`, `app/(backend)/api/v1/ops/reconciliation` | Reconciliation, ten checks (step 13) |
| `backend/supabase/migrations/*_g3_shop_rules.sql`, `backend/lib/shop/rules.ts` | `high_cod`, `checkout_velocity`; release/reject move the order (step 12) |
| `backend/lib/core/schemas.ts` (`ops*Query`), `readQuery()` in `backend/lib/core/http.ts` | Query-string filters, checked like request bodies |
