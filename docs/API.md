# Hatbazar API (core)

The backend is a JSON API built with Next.js Route Handlers under `app/api/v1/`. Route files stay thin (read JSON, check the session, call `lib/`, return JSON); the logic lives in `lib/`. Groups add their own endpoints under `/api/v1/<area>/` in the same style and list them in their group's `API.md`.

Try every endpoint with the Postman collection in [`postman/hatbazar.postman_collection.json`](../postman/hatbazar.postman_collection.json).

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

## Step 2: test people and agent float

### One-time set-up: `npm run seed:basics`
Run once against the database in `.env.local` (core team only on the shared project). Creates the fixed, fictional test accounts from the README, all with PIN **1234**, and gives each agent **Tk 5,00,000** of test e-money float. Running it again skips everything that exists.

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

Admins cannot be created through the API; the only admin comes from the seed.

### `record_transaction()`: how every payment is saved
All money movements go through one database function that, in one transaction, inserts the transaction row, posts its ledger entries (if `success`) or stores them (if `held`), and appends its audit lines. If any part fails nothing is kept. Server code calls it through `recordTransaction()` in `lib/core/record.ts`. Step 3 payments use the same call.

## Testing with Postman

1. `npm run dev` (needs `.env.local` with the Supabase URL and secret key).
2. Postman → **Import** → `postman/hatbazar.postman_collection.json`.
3. Run the folders in order (**0. Health**, **1. Auth**, **2. Admin setup** after `npm run seed:basics`), or use **Run collection**. The login request saves the code into the `otp` variable for you.
4. Change the collection variable `walletId` to register a fresh wallet (e.g. `01799000002`).
5. Folder **1b** checks that bad requests are refused.

## Code map

| File | Role |
|---|---|
| `app/api/v1/health/route.ts` | Health check |
| `app/api/v1/auth/*/route.ts`, `app/api/v1/me/route.ts` | Auth endpoints |
| `lib/core/auth.ts` | Register, PIN step, code step, logout |
| `lib/core/session.ts` | Encrypted session cookie, device id |
| `lib/core/http.ts` | `handle()`, `ok()`, `readJson()`, error shape |
| `lib/core/schemas.ts` | Request validation (zod) |
| `lib/core/crypto.ts`, `lib/core/kyc.ts` | Hashing and mock e-KYC (unit-tested) |
| `lib/core/audit.ts` | Audit log writer |
| `supabase/migrations/*_core_auth.sql` | `register_user()`, `ledger_totals()` |
| `app/api/v1/admin/*/route.ts`, `lib/core/admin.ts` | Admin endpoints |
| `lib/core/users.ts`, `lib/core/record.ts` | Create users, issue float, record transactions (shared with the seed script) |
| `scripts/seed/basics.ts` | `npm run seed:basics` |
| `supabase/migrations/*_core_record_transaction.sql` | `record_transaction()` |
| `supabase/migrations/*_core_auth_hardening.sql` | `otp_issue()`, `otp_attempt()`, `pin_gate()`, `pin_ok()`, `login_failures` table |
