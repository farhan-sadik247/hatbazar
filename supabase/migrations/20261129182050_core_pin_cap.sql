-- Wrong-PIN limits (second security review of core_auth_hardening).
--
-- The device id is a cookie the client controls, so it must not loosen the main limit.
-- New rules, all inside the 15-minute window and under the per-wallet lock:
--   1. Main cap: p_wallet_max (5) wrong PINs per wallet, counted across ALL devices,
--      blocks every device the owner has never signed in from.
--   2. Per device: p_device_max (5) wrong PINs per wallet from one device.
--   3. Absolute ceiling: p_ceiling (20) wrong PINs per wallet blocks EVERY device,
--      including the owner's known ones.
-- A known device (one the owner has signed in from) can still try after a stranger has used
-- up the main cap, so a stranger cannot lock the owner out, but only up to the ceiling.
-- The known-device exemption cannot be faked: device ids are 64-bit random values held in
-- an httpOnly cookie, so a stranger cannot learn or guess the owner's.

drop function public.pin_gate(text, text, integer, integer, integer);

create function public.pin_gate(
  p_wallet_id      text,
  p_device         text,
  p_window_minutes integer,
  p_device_max     integer,
  p_wallet_max     integer,
  p_ceiling        integer
) returns table (allowed boolean, reason text, reservation_id bigint)
language plpgsql
set search_path = ''
as $$
declare
  v_since        timestamptz := now() - make_interval(mins => p_window_minutes);
  v_wallet_count integer;
  v_device_count integer;
  v_known        boolean;
  v_id           bigint;
begin
  perform pg_advisory_xact_lock(hashtext('pin:' || p_wallet_id));

  select count(*) into v_wallet_count from public.login_failures f
   where f.wallet_id = p_wallet_id and f.at > v_since;

  -- 3. absolute ceiling, for every device
  if v_wallet_count >= p_ceiling then
    return query select false, 'ceiling'::text, null::bigint;
    return;
  end if;

  -- 2. per device
  select count(*) into v_device_count from public.login_failures f
   where f.wallet_id = p_wallet_id and f.device = p_device and f.at > v_since;
  if v_device_count >= p_device_max then
    return query select false, 'device'::text, null::bigint;
    return;
  end if;

  -- 1. main cap, for devices the owner has never used
  select exists (
    select 1 from public.devices d join public.users u on u.id = d.user_id
     where u.wallet_id = p_wallet_id and d.device = p_device
  ) into v_known;
  if not v_known and v_wallet_count >= p_wallet_max then
    return query select false, 'wallet'::text, null::bigint;
    return;
  end if;

  insert into public.login_failures (wallet_id, device) values (p_wallet_id, p_device)
  returning id into v_id;
  return query select true, null::text, v_id;
end
$$;

revoke all on function public.pin_gate(text, text, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.pin_gate(text, text, integer, integer, integer, integer) to service_role;
