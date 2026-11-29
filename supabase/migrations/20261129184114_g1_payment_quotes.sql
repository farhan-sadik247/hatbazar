-- Group 1 (wallet): payment quotes.
--
-- The brief: the customer sees the fee and total BEFORE confirming with the PIN.
-- POST /payments/quote stores the quote here; POST /payments/confirm uses it once.
-- Quotes live in the database (not the session cookie) so an old cookie replayed
-- cannot confirm the same payment twice.

create table public.payment_quotes (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users(id) on delete cascade,
  type             text not null check (type in ('send', 'cash_out', 'merchant_pay', 'cash_in')),
  counterparty_id  uuid not null references public.users(id),
  amount           integer not null check (amount > 0),
  fee              integer not null check (fee >= 0),
  total            integer not null check (total > 0),
  channel          text not null check (channel in ('app', 'web', 'agent', 'qr')),
  status           text not null default 'open' check (status in ('open', 'used', 'cancelled')),
  pin_tries        integer not null default 0 check (pin_tries >= 0),
  txn_id           text references public.transactions(id),
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now()
);
create index payment_quotes_user_idx on public.payment_quotes (user_id, created_at);

-- Claims an open, unexpired quote for its owner exactly once. Two confirms racing for the
-- same quote: only one gets the row back; the other gets nothing (409 in the API).
create function public.claim_quote(p_quote_id uuid, p_user_id uuid)
returns setof public.payment_quotes
language sql
set search_path = ''
as $$
  update public.payment_quotes q
     set status = 'used'
   where q.id = p_quote_id
     and q.user_id = p_user_id
     and q.status = 'open'
     and q.expires_at > now()
  returning q.*;
$$;

alter table public.payment_quotes enable row level security;
revoke all on public.payment_quotes from anon, authenticated;
grant select, insert, update on public.payment_quotes to service_role;

revoke all on function public.claim_quote(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_quote(uuid, uuid) to service_role;
