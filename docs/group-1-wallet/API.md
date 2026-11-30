# Server API: Hatbazar Wallet

Owner: back end. All money logic runs here. The browser never calls Supabase.

## Server Actions (forms)

| Action | Input | Does | Output / errors |
|---|---|---|---|
| `register` | name, city, wallet_id, nid, pin, pin2, consent | Validates, runs mock e-KYC, creates user + `W-` account + `kyc.kyc_checks` row, audit `wallet_opened` | Redirect to `/login`; field errors: `wallet_id` taken, PIN mismatch, NID format, sanction refused (`kyc_refused`) |
| `loginPin` | wallet_id, pin | Checks PIN, issues code (hash only), audit `login_pin_ok` / `login_pin_failed` | Code screen with the code shown once; generic error on failure |
| `loginCode` | code | Verifies hash + expiry, deletes code, starts session, records device, audit `login_ok` | Redirect to role home; 3 wrong tries → back to PIN |
| `resendCode` | — | Replaces the code | Code screen |
| `logout` | — | Destroys session, audit `logout` | Redirect `/` |
| `quote` | type (`send` / `merchant_pay` / `cash_out` / `cash_in`), to, amount | Validates counterparty and amount, computes `{amount, fee, total}`, saves draft | Redirect to confirm; errors next to fields |
| `confirmWithPin` | pin | Checks PIN (3 tries), then runs the payment path (below) | Redirect `/txn/[id]?result=1` |
| `cancelDraft` | — | Clears the draft, nothing moves | Back to home |
| `releaseHold` / `rejectHold` | txn id | Admin only; release posts stored entries; reject posts nothing; audit `hold_released` / `hold_rejected` | Back to holds |
| `writeExport` | — | Admin only; writes CSV + dictionary, audit `export_written` | Export page |

### Payment path inside `confirmWithPin`

1. audit `<type>_attempt` (amount, fee, counterparty id, channel — never the PIN).
2. `daily_send_limit` (send only) → `failed`, audit `send_refused`.
3. `velocity` (send, merchant pay, cash-out) → `held`, audit `hold_placed`.
4. `cashout_after_cashin` (cash-out only) → `held`, audit `hold_placed`.
4b. `amount_spike` (send, merchant pay, cash-out) → `held`, audit `hold_placed`.
5. Mock MFS `transfer` → check `amount` equals the quote.
6. Insert transaction, `post_transaction()`; `insufficient:` → `failed`, audit `<type>_refused`.
7. audit `<type>_posted`.

## Mock MFS service

`POST /api/mock-mfs/transfer` (called by the server only, with a shared secret header)

```json
// request
{ "txn_id": "9KX2A7QP", "type": "send", "amount": 500, "from": "01711000001", "to": "01711000005" }
// response 200
{ "ref": "HP7Q2KX9MN4A", "amount": 500, "status": "approved" }
```

The server refuses to post if `status` is not `approved` or `amount` differs from the quote, and records `provider_ref` on the transaction.

## Read-only JSON (optional, for a native client later)

| Route | Returns |
|---|---|
| `GET /api/v1/me` | wallet_id, name, role, city, tier, masked_id |
| `GET /api/v1/balance` | `{ balance_tk, source: "ledger" }` |
| `GET /api/v1/quote?type=send&amount=500` | `{ amount, fee, total }` |
| `GET /api/v1/history` | last 100 rows: id, type, amount, fee, status, rule, time, direction |
| `GET /api/v1/fees` | fee table and rule thresholds from `lib/config.ts` |

Payments are never accepted through JSON: the four screens keep the fee visible before the PIN.

## Public files

| Route | Content |
|---|---|
| `GET /export/transactions.csv` | Last written export (read-only, for Google Sheets) |
| `GET /export/data_dictionary.csv` | Dictionary |
