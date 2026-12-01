-- Core auth support (core team).
--   register_user(): creates the user, their ledger accounts and the KYC vault record
--                    in ONE transaction, so a failure never leaves a half-registered user.
--   ledger_totals(): trial-balance numbers for GET /api/v1/health.

create function public.register_user(
  p_wallet_id   text,
  p_name        text,
  p_role        text,
  p_city        text,
  p_tier        text,
  p_masked_id   text,
  p_consent     boolean,
  p_pin_salt    text,
  p_pin_hash    text,
  p_fingerprint text,
  p_match       text
) returns uuid
language plpgsql
security definer          -- needed to write kyc.kyc_checks; callable by service_role only
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.users u where u.wallet_id = p_wallet_id) then
    raise exception 'wallet_taken: %', p_wallet_id;
  end if;

  insert into public.users (wallet_id, name, role, city, tier, masked_id, consent, pin_salt, pin_hash)
  values (p_wallet_id, trim(p_name), p_role, p_city, p_tier, p_masked_id, p_consent, p_pin_salt, p_pin_hash)
  returning id into v_id;

  -- Ledger accounts by role (prefixes: docs/STACK.md, shared vocabulary)
  if p_role = 'customer' then
    insert into public.accounts (code, owner_id, kind, name)
    values ('W-' || p_wallet_id, v_id, 'customer_wallet', trim(p_name));
  elsif p_role = 'agent' then
    insert into public.accounts (code, owner_id, kind, name)
    values ('A-' || p_wallet_id, v_id, 'agent_float', trim(p_name) || ' float');
  elsif p_role = 'merchant' then
    insert into public.accounts (code, owner_id, kind, name) values
      ('MU-' || p_wallet_id, v_id, 'merchant_unsettled', trim(p_name) || ' takings (unsettled)'),
      ('MS-' || p_wallet_id, v_id, 'merchant_settled', trim(p_name) || ' settled balance');
  elsif p_role = 'seller' then
    insert into public.accounts (code, owner_id, kind, name)
    values ('S-' || p_wallet_id, v_id, 'seller_payable', trim(p_name) || ' payable');
  end if;  -- admin: no ledger account

  insert into kyc.kyc_checks (user_id, nid_fingerprint, match_result, sanction_clear)
  values (v_id, p_fingerprint, p_match, true);

  return v_id;
end
$$;

create function public.ledger_totals()
returns table (total_debit bigint, total_credit bigint, lines bigint, accounts bigint)
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(l.debit), 0)::bigint,
         coalesce(sum(l.credit), 0)::bigint,
         count(*)::bigint,
         (select count(*) from public.accounts)::bigint
    from public.ledger_entries l;
$$;

revoke all on function public.register_user(text, text, text, text, text, text, boolean, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.ledger_totals() from public, anon, authenticated;
grant execute on function public.register_user(text, text, text, text, text, text, boolean, text, text, text, text)
  to service_role;
grant execute on function public.ledger_totals() to service_role;
