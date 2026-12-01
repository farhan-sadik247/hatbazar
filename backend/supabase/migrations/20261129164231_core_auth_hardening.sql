-- Sign-in hardening (security review of core_auth).
--
-- 1. Resending a code no longer resets the wrong-code counter, and resends are capped:
--    after the cap the user must enter the PIN again.            -> otps.sends, otp_issue()
-- 2. The wrong-code counter is checked and increased atomically,
--    so parallel guesses cannot all see "0 tries".                -> otp_attempt()
-- 3. Wrong PINs are counted per wallet AND device, plus a wallet-wide cap that does not
--    apply to devices the owner has already used: a stranger cannot lock the owner out.
--    The count is reserved under a lock, so parallel PIN guesses cannot race past the cap.
--                                                                 -> login_failures, pin_gate(), pin_ok()

------------------------------------------------------------------------------
-- One-time codes
------------------------------------------------------------------------------

alter table public.otps add column sends integer not null default 1 check (sends >= 1);

-- p_fresh = true  : a new sign-in after a correct PIN (tries and sends start again)
-- p_fresh = false : "send a new code" for the sign-in in progress (tries carried over)
-- Returns 'ok', 'no_login' (nothing to resend) or 'too_many_sends' (row deleted: enter the PIN again).
create function public.otp_issue(
  p_user_id uuid, p_hash text, p_ttl_seconds integer, p_fresh boolean, p_max_sends integer
) returns text
language plpgsql
set search_path = ''
as $$
declare
  v_sends integer;
begin
  if p_fresh then
    insert into public.otps (user_id, otp_hash, expires_at, tries, sends)
    values (p_user_id, p_hash, now() + make_interval(secs => p_ttl_seconds), 0, 1)
    on conflict (user_id) do update
      set otp_hash = excluded.otp_hash, expires_at = excluded.expires_at, tries = 0, sends = 1;
    return 'ok';
  end if;

  select o.sends into v_sends from public.otps o where o.user_id = p_user_id for update;
  if not found then
    return 'no_login';
  end if;
  if v_sends >= p_max_sends then
    delete from public.otps o where o.user_id = p_user_id;
    return 'too_many_sends';
  end if;
  update public.otps o
     set otp_hash = p_hash,
         expires_at = now() + make_interval(secs => p_ttl_seconds),
         sends = o.sends + 1                 -- tries are NOT reset
   where o.user_id = p_user_id;
  return 'ok';
end
$$;

-- Checks one guess under a row lock. Returns:
--   ('ok', 0)          right code; the row is deleted (single use)
--   ('invalid', n)     wrong code; n tries left
--   ('locked', 0)      wrong code and no tries left; row deleted
--   ('expired', 0)     too late; row deleted
--   ('missing', 0)     no code for this user
create function public.otp_attempt(p_user_id uuid, p_hash text, p_max_tries integer)
returns table (status text, tries_left integer)
language plpgsql
set search_path = ''
as $$
declare
  v public.otps%rowtype;
begin
  select * into v from public.otps o where o.user_id = p_user_id for update;
  if not found then
    return query select 'missing'::text, 0;
    return;
  end if;
  if v.expires_at < now() then
    delete from public.otps o where o.user_id = p_user_id;
    return query select 'expired'::text, 0;
    return;
  end if;
  if v.otp_hash = p_hash then
    delete from public.otps o where o.user_id = p_user_id;
    return query select 'ok'::text, 0;
    return;
  end if;
  if v.tries + 1 >= p_max_tries then
    delete from public.otps o where o.user_id = p_user_id;
    return query select 'locked'::text, 0;
    return;
  end if;
  update public.otps o set tries = o.tries + 1 where o.user_id = p_user_id;
  return query select 'invalid'::text, p_max_tries - (v.tries + 1);
end
$$;

------------------------------------------------------------------------------
-- Wrong-PIN counting
------------------------------------------------------------------------------

create table public.login_failures (
  id         bigint generated always as identity primary key,
  wallet_id  text not null,
  device     text not null,
  at         timestamptz not null default now()
);
create index login_failures_wallet_idx on public.login_failures (wallet_id, at);

-- Call BEFORE checking the PIN. Under a per-wallet lock it counts recent failures and,
-- if allowed, reserves one failure row for this attempt (returned as reservation_id).
-- If the PIN then turns out right, call pin_ok(reservation_id) to remove the reservation.
-- Returns allowed = false with reason 'device' or 'wallet' when a cap is reached.
create function public.pin_gate(
  p_wallet_id text, p_device text, p_window_minutes integer, p_device_max integer, p_wallet_max integer
) returns table (allowed boolean, reason text, reservation_id bigint)
language plpgsql
set search_path = ''
as $$
declare
  v_since        timestamptz := now() - make_interval(mins => p_window_minutes);
  v_device_count integer;
  v_wallet_count integer;
  v_known        boolean;
  v_id           bigint;
begin
  -- one attempt at a time per wallet, so parallel guesses cannot race past the caps
  perform pg_advisory_xact_lock(hashtext('pin:' || p_wallet_id));

  select count(*) into v_device_count from public.login_failures f
   where f.wallet_id = p_wallet_id and f.device = p_device and f.at > v_since;
  if v_device_count >= p_device_max then
    return query select false, 'device'::text, null::bigint;
    return;
  end if;

  select exists (
    select 1 from public.devices d join public.users u on u.id = d.user_id
     where u.wallet_id = p_wallet_id and d.device = p_device
  ) into v_known;

  if not v_known then
    select count(*) into v_wallet_count from public.login_failures f
     where f.wallet_id = p_wallet_id and f.at > v_since;
    if v_wallet_count >= p_wallet_max then
      return query select false, 'wallet'::text, null::bigint;
      return;
    end if;
  end if;

  insert into public.login_failures (wallet_id, device) values (p_wallet_id, p_device)
  returning id into v_id;
  return query select true, null::text, v_id;
end
$$;

-- The PIN was right: this attempt does not count as a failure.
create function public.pin_ok(p_reservation_id bigint) returns void
language sql
set search_path = ''
as $$
  delete from public.login_failures f where f.id = p_reservation_id;
$$;

------------------------------------------------------------------------------
-- Lock to the server
------------------------------------------------------------------------------

alter table public.login_failures enable row level security;
revoke all on public.login_failures from anon, authenticated;
grant select, insert, delete on public.login_failures to service_role;

revoke all on function public.otp_issue(uuid, text, integer, boolean, integer) from public, anon, authenticated;
revoke all on function public.otp_attempt(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.pin_gate(text, text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.pin_ok(bigint) from public, anon, authenticated;
grant execute on function public.otp_issue(uuid, text, integer, boolean, integer) to service_role;
grant execute on function public.otp_attempt(uuid, text, integer) to service_role;
grant execute on function public.pin_gate(text, text, integer, integer, integer) to service_role;
grant execute on function public.pin_ok(bigint) to service_role;
