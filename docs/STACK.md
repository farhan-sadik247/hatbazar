# Stack and shared foundation

All four groups build **one website in one repository**, on the same stack and the same core pieces: login, ledger, audit log, KYC vault, export and installable website. Groups add their own tables and postings on top (see each group's `DATA_MODEL.md`).

## 1. The stack

| Layer | Choice | Why |
|---|---|---|
| Website + installable wallet | **Next.js** (App Router) + **TypeScript** | One codebase serves the laptop website and the phone wallet |
| Styling | **Tailwind CSS** with the tokens in `DESIGN.md`; **Lucide** icons; **Anek Bangla** via `next/font` | Consistent look across groups |
| Server logic | Next.js **Server Actions** and **Route Handlers**, files under `lib/` marked `import 'server-only'` | "Screens display, the server decides" |
| Database | **Supabase Postgres, cloud only** (free tier; no Docker needed). The Supabase CLI is used only to link the project and push migrations | Real transactions, triggers, functions |
| Money posting | One Postgres function, `post_transaction()` | Debits = credits and no-negative enforced in one place |
| Sessions | **iron-session** (encrypted httpOnly cookie) | Simple, no third-party auth needed |
| PIN hashing | Node `crypto.scrypt` with a 16-byte salt | Built in, works on Vercel |
| Validation | **zod** on the server | Same rules for forms and API |
| QR | `qrcode` to draw; typing the code is the fallback to scanning | |
| Installable | `app/manifest.ts` + a small `public/sw.js` | "Add to Home screen" gives the wallet app |
| Tests | **Vitest** (rules, fees, ledger) + optional **Playwright** (login → send → result) | |
| Scripts | `tsx scripts/seed.ts`, `tsx scripts/export.ts` | Seed and export use the same `lib/` code |
| Hosting | **Vercel** + **Supabase** free tiers | Enough for a class demo |

Payment service: each group writes its **own mock MFS API** inside the app (`app/api/mock-mfs/...`). No real bKash, Nagad or Rocket sandbox. Shop groups may later add the SSLCommerz sandbox, but the mock is the baseline.

## 2. Repository layout (one repo, one website)

Repository: <https://github.com/farhan-sadik247/hatbazar>. Who owns which folder and how branches work: `WORKFLOW.md`.

```
app/
  (site)/              landing, fees and rules, register, test accounts, /app install page   ← core
  login/               PIN step, code step                                                    ← core
  txn/[id]/            transaction page with the ledger slip                                  ← core
  ops/                 overview + trial balance, holds, transactions, audit, kyc, export, dashboard ← core
  api/mock-mfs/        the mock payment service (Hatbazar Pay)                                ← core
  export/[file]/       public read-only CSV for Google Sheets                                 ← core
  (wallet)/            wallet home, send, cash-out, history, profile                          ← G1
  (wallet)/pay/merchant/  pay a shop (scan or type)                                           ← G2
  agent/               agent desk, cash-in                                                    ← G1
  merchant/            takings, QR, settlement                                                ← G2
  store/               Store catalogue and checkout                                           ← G3
  bazar/  seller/      Bazar catalogue, seller desk                                           ← G4
  orders/  hatpay/     orders, status track, mock payment page                                ← G3 + G4
  manifest.ts
components/            Button, Input, FeeBox, LedgerSlip, StatusTrack, … (DESIGN.md)          ← core
lib/
  core/                config.ts, db.ts, auth.ts, ledger.ts, audit.ts, export.ts, rules-runner.ts
  wallet/              send, cash-in, cash-out, wallet rules                                  ← G1
  merchant/            merchant pay, settlement                                               ← G2
  shop/                cart, checkout, payment validation, order states, shop rules           ← G3 + G4
  bazar/               listings, escrow release                                               ← G4
supabase/migrations/   YYYYMMDDHHMM_<core|g1|g2|g3|g4>_<what>.sql
scripts/seed/          core.ts, wallet.ts, merchant.ts, store.ts, bazar.ts  (run by `npm run seed`)
scripts/export.ts
tests/                 core/, wallet/, merchant/, shop/, bazar/
public/sw.js, public/icons/
```

### Shared vocabulary (add new names here in the same PR)

| Thing | Values |
|---|---|
| `users.role` | `customer`, `agent`, `merchant`, `seller`, `admin` |
| `transactions.product_line` | `wallet` (G1), `merchant` (G2), `shop` (G3), `market` (G4) |
| `transactions.txn_type` | `float_issue`, `cash_in`, `send`, `cash_out` (G1) · `merchant_pay`, `settlement` (G2) · `checkout`, `cod_collected`, `refund` (G3/G4) · `escrow_release` (G4) |
| Ledger account prefixes | `W-` customer wallet · `A-` agent float · `MU-` / `MS-` merchant unsettled / settled · `S-` Bazar seller payable · system: `SYS-FEE`, `SYS-ISSUE`, `MFS-CLR`, `COD-CLR`, `SHOP-REV`, `SHOP-DLV`, `MKT-DLV`, `ESCROW` |
| Rule names | G1/G2: `daily_send_limit`, `velocity`, `cashout_after_cashin` · G3/G4: `amount_mismatch`, `checkout_velocity`, `high_cod` |
| Channels | `app`, `web`, `agent`, `qr` |
| Methods | `mfs`, `cod` |

### One export file for the whole site

Columns (every row has all of them; blank where they do not apply):
`txn_id, occurred_at, product_line, city, channel, method, txn_type, amount_tk, fee_tk, delivery_tk, status, rule_name, merchant_code, order_id, order_status`.
Each group's dictionary describes the values its own rows use; each group's dashboard filters on `product_line`.

## 3. Login: PIN, then a one-time code (no SMS)

1. **PIN step** (`/login`): user enters wallet id and PIN. Server loads the user and compares `scrypt(pin, salt)` with the stored hash using `timingSafeEqual`. Wrong → generic error "The wallet id or PIN is not right", audit `login_pin_failed`.
2. **Code issued** only after a correct PIN: a random 6-digit code; store `sha256(user_id + ':' + code)` with `expires_at = now() + 3 minutes`, `tries = 0`. Audit `login_pin_ok`.
3. **Code screen** (`/login/code`): show the code inside the `MockSms` box ("Shown here because test money has no SMS"). The user types or pastes it.
4. **Verify:** hash matches and not expired → **delete the code row**, start the session, record the device, audit `login_ok`. Wrong → `tries + 1`; on the 3rd wrong try or after expiry delete the row and send the user back to the PIN step. Audit `login_otp_failed`.
5. **Session:** iron-session cookie `hb_session` (httpOnly, sameSite=lax, secure in production), lifetime 8 hours or until logout. The code is never reused as a session key.
6. **Logout** destroys the session and writes `logout`.

The code is passed to the code screen in the server response (or a short-lived server-side lookup), never in the URL and never in plain text in the database.

```ts
// lib/auth.ts (sketch)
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

## 4. Core tables (every group)

```sql
create table users (
  id uuid primary key default gen_random_uuid(),
  wallet_id text unique not null,           -- 01711000001
  name text not null,
  role text not null,                       -- customer | agent | merchant | seller | admin
  city text not null,
  tier text not null default 'full',        -- full | basic
  masked_id text,                           -- ****-****-6789
  consent boolean not null default true,
  pin_salt text not null,
  pin_hash text not null,
  created_at timestamptz not null default now()
);

create table devices (
  user_id uuid references users(id), device text not null, first_seen timestamptz not null default now(),
  primary key (user_id, device)
);

create table otps (
  user_id uuid primary key references users(id), otp_hash text not null,
  expires_at timestamptz not null, tries int not null default 0
);

create table accounts (
  code text primary key,                    -- W-01711000001, SYS-FEE
  owner_id uuid references users(id),
  kind text not null,                       -- customer_wallet, agent_float, fee_income, ...
  name text not null,
  may_go_negative boolean not null default false   -- true only for issuance / courier cash
);

create table transactions (
  id text primary key,                      -- 9KX2A7QP
  product_line text not null,               -- wallet | merchant | shop | market
  txn_type text not null,
  from_user uuid references users(id), to_user uuid references users(id),
  amount integer not null check (amount > 0),
  fee integer not null default 0,
  delivery integer not null default 0,
  channel text not null,                    -- app | web | agent | qr
  city text not null,
  method text not null default 'mfs',       -- mfs | cod
  status text not null check (status in ('success','failed','held')),
  rule_name text, reason text, order_id integer, provider_ref text, device text,
  pending jsonb,                            -- entries stored with a hold, posted on release
  created_at timestamptz not null default now(), updated_at timestamptz
);

create table ledger_entries (
  id bigserial primary key,
  txn_id text not null references transactions(id),
  account text not null references accounts(code),
  debit integer not null default 0 check (debit >= 0),
  credit integer not null default 0 check (credit >= 0),
  created_at timestamptz not null default now(),
  check ((debit = 0) <> (credit = 0))       -- exactly one side per line
);

create table audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor text not null,                      -- wallet id or 'system'
  action text not null,                     -- send_attempt, hold_placed, ...
  txn_id text, order_id integer, rule text, detail text
);
```

### Append-only, enforced by the database

```sql
create function forbid_change() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;

create trigger ledger_no_update before update or delete on ledger_entries
  for each row execute function forbid_change();
create trigger audit_no_update before update or delete on audit_log
  for each row execute function forbid_change();
```

### The only way money moves

```sql
-- p_entries: [{"account":"W-01711000001","debit":505,"credit":0}, ...]
create function post_transaction(p_txn_id text, p_entries jsonb) returns void
language plpgsql as $$
declare
  d bigint; c bigint; r record; bal bigint;
begin
  select coalesce(sum((e->>'debit')::int),0), coalesce(sum((e->>'credit')::int),0)
    into d, c from jsonb_array_elements(p_entries) e;
  if d <> c or d <= 0 then
    raise exception 'unbalanced: debits % credits %', d, c;
  end if;

  -- lock the accounts involved, in a fixed order, so two payments cannot overspend together
  perform 1 from accounts
   where code in (select e->>'account' from jsonb_array_elements(p_entries) e)
   order by code for update;

  for r in
    select e->>'account' as account,
           sum((e->>'credit')::int - (e->>'debit')::int) as net
      from jsonb_array_elements(p_entries) e group by 1
  loop
    if r.net < 0 and not (select may_go_negative from accounts where code = r.account) then
      select coalesce(sum(credit - debit),0) into bal from ledger_entries where account = r.account;
      if bal + r.net < 0 then
        raise exception 'insufficient:%', r.account;
      end if;
    end if;
  end loop;

  insert into ledger_entries (txn_id, account, debit, credit)
  select p_txn_id, e->>'account', (e->>'debit')::int, (e->>'credit')::int
    from jsonb_array_elements(p_entries) e
   where (e->>'debit')::int + (e->>'credit')::int > 0;
end $$;

create view balances as
  select a.code, a.name, a.kind, coalesce(sum(l.credit - l.debit),0) as balance
    from accounts a left join ledger_entries l on l.account = a.code group by a.code;
```

Application code calls it as `supabase.rpc('post_transaction', { p_txn_id, p_entries })` and turns `insufficient:W-…` into the message "Not enough balance…".

### Lock the database to the server

```sql
alter table users enable row level security;          -- repeat for every table
revoke all on all tables in schema public from anon, authenticated;
revoke execute on function post_transaction from anon, authenticated, public;
```

No policies are created, so only the server (service role) can read or write.

## 5. KYC vault (kept apart)

```sql
create schema vault;
create table vault.kyc_checks (
  user_id uuid primary key references public.users(id),
  nid_fingerprint text not null,           -- sha256('hatbazar-kyc:' || nid); the NID itself is dropped
  match_result text not null check (match_result in ('match','partial','no_match')),
  sanction_clear boolean not null,
  checked_at timestamptz not null default now()
);
revoke all on schema vault from anon, authenticated, public;
```

Mock e-KYC rule (same for all groups): NID must be 10, 13 or 17 digits; ending in `00` → partial match, basic tier; ending in `13` → sanction hit, registration refused. The profile keeps only `****-****-` + last 4 digits. Only the ops KYC screen joins `users` with `vault.kyc_checks`. The export and dashboard never touch `vault`.

## 6. The path of one payment (all groups)

1. **Details screen** posts the counterparty and amount to a Server Action.
2. Server validates (zod), looks up the counterparty, computes `quote = { amount, fee, total }` from `lib/config.ts`, stores a draft in the session.
3. **Confirm screen** shows the `FeeBox` from the draft.
4. **PIN screen**: server checks the PIN.
5. Server writes audit `<type>_attempt`, then runs the group's rules in order:
   - refuse rule fires → transaction `failed` with `rule_name`, audit `<type>_refused`;
   - hold rule fires → transaction `held` with `rule_name` and `pending` entries, audit `hold_placed`;
6. Calls the **mock MFS** and checks the returned amount equals the quote.
7. Inserts the transaction row, calls `post_transaction()`. Insufficient balance → `failed`, audit `<type>_refused`.
8. Audit `<type>_posted`, redirect to `/txn/[id]?result=1` showing the `LedgerSlip`.

## 7. Installable website (the "app")

- `app/manifest.ts`: name "Hatbazar", `display: 'standalone'`, `start_url: '/?source=app'`, theme colour `#2B3BAA`, icons 192 and 512 (plus maskable).
- `public/sw.js`: register on HTTPS; cache static assets only; never cache pages that show balances.
- A small client script sets a cookie `hb_channel=app` when `display-mode: standalone` (or `?source=app`), otherwise `web`. The server reads it when recording a transaction's `channel`.
- An `/app` page shows a QR of the site URL and the "Add to Home screen" steps for Android and iPhone.

## 8. Export → Google Sheets → Looker Studio

- `lib/export.ts` builds one row per transaction from `transactions` (+ `orders` for shops). It never reads `users.name`, devices, OTPs, PIN hashes or `vault`.
- Ops desk button "Write export" (and `npm run export`) writes `transactions.csv`, `data_dictionary.csv` and `data_dictionary.md` to Supabase Storage or `public/export`, served read-only at `/export/transactions.csv`.
- Google Sheet: `=IMPORTDATA("https://<site>/export/transactions.csv")`. Looker Studio connects to that Sheet.
- Times exported as `YYYY-MM-DDTHH:MM:SS+06:00`.

## 9. Seed script

`scripts/seed.ts` resets the database (truncate in dependency order, then re-create test accounts) and replays **21 days** of activity by calling the same `lib/` functions with a moved clock, so every rule fires for real. Use a fixed random seed so a reset gives the same rows. Targets: 300+ rows, 14+ dates, 3+ cities, more than one channel, successes, failures and holds, and at least one hit for each fraud rule.

## 10. Running it

```bash
npm install
cp .env.example .env.local          # fill SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET
npm run dev                         # http://localhost:3000
npm test

# core team only (they change the shared cloud database):
npx supabase login
npx supabase link --project-ref <project-ref>
npm run db:push                     # applies supabase/migrations to the cloud project
npm run seed                        # test accounts + 300+ transactions
npm run export                      # writes the CSV and dictionary
```

Rules for a shared cloud database:

- Only the core team runs `db:push` and `seed` on the shared project; a seed resets everyone's data.
- Teammates who want to experiment create their own free Supabase project (2 per account) and point their own `.env.local` at it.
- Before every checkpoint, open the shared project (free projects pause after a week idle).
