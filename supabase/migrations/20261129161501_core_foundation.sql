-- Hatbazar core foundation (owned by the core team; see docs/STACK.md).
--
-- Tables every group uses: users, devices, otps, accounts, transactions,
-- ledger_entries, audit_log, plus the KYC vault in its own schema `kyc`.
-- Money moves only through post_transaction(). Ledger and audit are append-only.
-- Only the server (service_role) can read or write; the browser roles get nothing.
--
-- Note: Supabase already uses a schema called `vault` for its own secrets
-- feature, so our KYC vault lives in the schema `kyc`.

------------------------------------------------------------------------------
-- 1. People and sign-in
------------------------------------------------------------------------------

create table public.users (
  id          uuid primary key default gen_random_uuid(),
  wallet_id   text not null unique check (wallet_id ~ '^01[3-9][0-9]{8}$'),
  name        text not null check (length(trim(name)) >= 3),
  role        text not null check (role in ('customer', 'agent', 'merchant', 'seller', 'admin')),
  city        text not null,
  tier        text not null default 'full' check (tier in ('full', 'basic')),
  masked_id   text,                       -- ****-****-6789; never the full NID
  consent     boolean not null default true,
  pin_salt    text not null,              -- scrypt salt
  pin_hash    text not null,              -- scrypt hash; never the PIN
  created_at  timestamptz not null default now()
);

create table public.devices (
  user_id     uuid not null references public.users(id) on delete cascade,
  device      text not null,
  first_seen  timestamptz not null default now(),
  primary key (user_id, device)
);

-- One-time codes: only a SHA-256 hash, deleted on use.
create table public.otps (
  user_id     uuid primary key references public.users(id) on delete cascade,
  otp_hash    text not null,
  expires_at  timestamptz not null,
  tries       integer not null default 0 check (tries >= 0)
);

------------------------------------------------------------------------------
-- 2. Ledger
------------------------------------------------------------------------------

-- Account codes: W-<wallet> customer, A-<wallet> agent float, MU-/MS-<wallet> merchant
-- unsettled/settled, S-<wallet> seller payable, plus the system accounts inserted below.
create table public.accounts (
  code             text primary key check (code ~ '^[A-Z]+(-[A-Z0-9]+)*$'),
  owner_id         uuid references public.users(id),
  kind             text not null,
  name             text not null,
  may_go_negative  boolean not null default false,
  created_at       timestamptz not null default now()
);

create table public.transactions (
  id            text primary key check (id ~ '^[A-HJ-NP-Z2-9]{8}$'),   -- 9KX2A7QP
  product_line  text not null check (product_line in ('wallet', 'merchant', 'shop', 'market')),
  txn_type      text not null,
  from_user     uuid references public.users(id),
  to_user       uuid references public.users(id),
  amount        integer not null check (amount > 0),
  fee           integer not null default 0,           -- negative only on a refund
  delivery      integer not null default 0 check (delivery >= 0),
  channel       text not null check (channel in ('app', 'web', 'agent', 'qr')),
  city          text not null,
  method        text not null default 'mfs' check (method in ('mfs', 'cod')),
  status        text not null check (status in ('success', 'failed', 'held')),
  rule_name     text,
  reason        text,
  order_id      integer,
  merchant_code text,
  provider_ref  text,
  device        text,
  pending       jsonb,                                 -- entries stored with a hold
  created_at    timestamptz not null default now(),
  updated_at    timestamptz,
  check (status <> 'held' or rule_name is not null),   -- every hold names its rule
  check (fee >= 0 or txn_type = 'refund')
);
create index transactions_from_idx on public.transactions (from_user, created_at);
create index transactions_to_idx on public.transactions (to_user, created_at);
create index transactions_created_idx on public.transactions (created_at);
create index transactions_order_idx on public.transactions (order_id) where order_id is not null;

create table public.ledger_entries (
  id          bigint generated always as identity primary key,
  txn_id      text not null references public.transactions(id),
  account     text not null references public.accounts(code),
  debit       integer not null default 0 check (debit >= 0),
  credit      integer not null default 0 check (credit >= 0),
  created_at  timestamptz not null default now(),
  check ((debit = 0) <> (credit = 0))                  -- exactly one side per line
);
create index ledger_entries_account_idx on public.ledger_entries (account);
create index ledger_entries_txn_idx on public.ledger_entries (txn_id);

------------------------------------------------------------------------------
-- 3. Audit log
------------------------------------------------------------------------------

create table public.audit_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  actor     text not null,                 -- wallet id or 'system'
  action    text not null,                 -- send_attempt, hold_placed, login_ok …
  txn_id    text,
  order_id  integer,
  rule      text,
  detail    text
);
create index audit_log_txn_idx on public.audit_log (txn_id);
create index audit_log_order_idx on public.audit_log (order_id);
create index audit_log_at_idx on public.audit_log (at);

------------------------------------------------------------------------------
-- 4. Append-only: the database refuses UPDATE and DELETE on ledger and audit.
--    (TRUNCATE stays possible so the seed script can reset test data.)
------------------------------------------------------------------------------

create function public.forbid_change() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'P0001';
end
$$;

create trigger ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row execute function public.forbid_change();

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function public.forbid_change();

------------------------------------------------------------------------------
-- 5. The only way money moves
--    p_entries: [{"account":"W-01711000001","debit":505,"credit":0}, …]
--    Raises 'unbalanced: …', 'bad entry: …', or 'insufficient:<account>'.
------------------------------------------------------------------------------

create function public.post_transaction(p_txn_id text, p_entries jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_debit   bigint;
  v_credit  bigint;
  v_row     record;
  v_balance bigint;
  v_may_neg boolean;
begin
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'bad entry: entries must be a non-empty array';
  end if;

  -- every line: an account, whole-taka debit and credit, never negative
  if exists (
    select 1 from jsonb_array_elements(p_entries) e
    where coalesce(e->>'account', '') = ''
       or coalesce(e->>'debit', '0') !~ '^[0-9]+$'
       or coalesce(e->>'credit', '0') !~ '^[0-9]+$'
  ) then
    raise exception 'bad entry: each line needs an account and whole-taka debit/credit';
  end if;

  select coalesce(sum((e->>'debit')::int), 0), coalesce(sum((e->>'credit')::int), 0)
    into v_debit, v_credit
    from jsonb_array_elements(p_entries) e;

  if v_debit <> v_credit or v_debit <= 0 then
    raise exception 'unbalanced: debits % credits %', v_debit, v_credit;
  end if;

  -- lock the accounts involved, in a fixed order, so two payments cannot overspend together
  perform 1 from public.accounts a
   where a.code in (select e->>'account' from jsonb_array_elements(p_entries) e)
   order by a.code
   for update;

  for v_row in
    select e->>'account' as account,
           sum(coalesce((e->>'credit')::int, 0) - coalesce((e->>'debit')::int, 0)) as net
      from jsonb_array_elements(p_entries) e
     group by 1
  loop
    select a.may_go_negative into v_may_neg from public.accounts a where a.code = v_row.account;
    if not found then
      raise exception 'bad entry: unknown account %', v_row.account;
    end if;
    if v_row.net < 0 and not v_may_neg then
      select coalesce(sum(l.credit - l.debit), 0) into v_balance
        from public.ledger_entries l where l.account = v_row.account;
      if v_balance + v_row.net < 0 then
        raise exception 'insufficient:%', v_row.account;
      end if;
    end if;
  end loop;

  insert into public.ledger_entries (txn_id, account, debit, credit)
  select p_txn_id, e->>'account', coalesce((e->>'debit')::int, 0), coalesce((e->>'credit')::int, 0)
    from jsonb_array_elements(p_entries) e
   where coalesce((e->>'debit')::int, 0) + coalesce((e->>'credit')::int, 0) > 0;
end
$$;

-- Balance is always computed, never stored.
create view public.balances with (security_invoker = true) as
  select a.code, a.name, a.kind, a.owner_id,
         coalesce(sum(l.credit - l.debit), 0)::bigint as balance
    from public.accounts a
    left join public.ledger_entries l on l.account = a.code
   group by a.code;

------------------------------------------------------------------------------
-- 6. System accounts (shared by all groups; see docs/STACK.md vocabulary)
------------------------------------------------------------------------------

insert into public.accounts (code, kind, name, may_go_negative) values
  ('SYS-FEE',   'fee_income',       'Fee income',                         false),
  ('SYS-ISSUE', 'issuance',         'E-money issuance (test)',            true),
  ('MFS-CLR',   'mfs_clearing',     'MFS clearing (collected for us)',    true),
  ('COD-CLR',   'cod_clearing',     'Courier cash collected (COD)',       true),
  ('SHOP-REV',  'shop_revenue',     'Hatbazar Store sales',               false),
  ('SHOP-DLV',  'delivery_income',  'Hatbazar Store delivery income',     false),
  ('MKT-DLV',   'delivery_income',  'Bazar delivery income',              false),
  ('ESCROW',    'escrow',           'Bazar escrow (buyer funds held)',    false);

------------------------------------------------------------------------------
-- 7. KYC vault: kept apart in its own schema, not exposed to the Data API.
--    The server reaches it only through the two functions below.
------------------------------------------------------------------------------

create schema kyc;

create table kyc.kyc_checks (
  user_id          uuid primary key references public.users(id) on delete cascade,
  nid_fingerprint  text not null,         -- sha256('hatbazar-kyc:' || nid); the NID itself is dropped
  match_result     text not null check (match_result in ('match', 'partial', 'no_match')),
  sanction_clear   boolean not null,
  checked_at       timestamptz not null default now()
);

create function public.kyc_record(
  p_user_id uuid, p_fingerprint text, p_match text, p_sanction_clear boolean
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into kyc.kyc_checks (user_id, nid_fingerprint, match_result, sanction_clear)
  values (p_user_id, p_fingerprint, p_match, p_sanction_clear)
  on conflict (user_id) do update
    set nid_fingerprint = excluded.nid_fingerprint,
        match_result = excluded.match_result,
        sanction_clear = excluded.sanction_clear,
        checked_at = now();
$$;

-- For the ops KYC screen only. Returns the match result, never the fingerprint.
create function public.kyc_list()
returns table (user_id uuid, match_result text, sanction_clear boolean, checked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select k.user_id, k.match_result, k.sanction_clear, k.checked_at from kyc.kyc_checks k;
$$;

------------------------------------------------------------------------------
-- 8. Lock everything to the server
------------------------------------------------------------------------------

alter table public.users          enable row level security;
alter table public.devices        enable row level security;
alter table public.otps           enable row level security;
alter table public.accounts       enable row level security;
alter table public.transactions   enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.audit_log      enable row level security;
alter table kyc.kyc_checks        enable row level security;
-- No policies: anon and authenticated can never read or write. service_role bypasses RLS.

revoke all on all tables in schema public from anon, authenticated;
revoke all on schema kyc from public, anon, authenticated;
revoke all on all tables in schema kyc from public, anon, authenticated;

grant select, insert, update, delete on
  public.users, public.devices, public.otps, public.accounts, public.transactions
  to service_role;
grant select, insert on public.ledger_entries, public.audit_log to service_role;   -- append-only
grant truncate on all tables in schema public to service_role;                     -- seed reset
grant select on public.balances to service_role;

revoke all on function public.post_transaction(text, jsonb) from public, anon, authenticated;
revoke all on function public.kyc_record(uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function public.kyc_list() from public, anon, authenticated;
revoke all on function public.forbid_change() from public, anon, authenticated;
grant execute on function public.post_transaction(text, jsonb) to service_role;
grant execute on function public.kyc_record(uuid, text, text, boolean) to service_role;
grant execute on function public.kyc_list() to service_role;
