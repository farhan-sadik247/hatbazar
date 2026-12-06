-- Reset PIN (signed out) and change PIN (signed in).
--
--   kyc_nid_matches()  Forgot PIN, step 1: does this NID fingerprint match the one in the KYC vault?
--                      Answers yes or no only; the fingerprint itself never leaves the vault.
--   set_pin()          Saves a new PIN hash and, in the same step, clears the wallet's wrong-PIN
--                      count and any unused one-time code, so the old PIN's history cannot carry over.
--
-- The PIN and the NID never reach the database: only the scrypt hash and the sha256 fingerprint do.

create function public.kyc_nid_matches(p_user_id uuid, p_fingerprint text) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from kyc.kyc_checks k
     where k.user_id = p_user_id and k.nid_fingerprint = p_fingerprint
  );
$$;

create function public.set_pin(p_user_id uuid, p_salt text, p_hash text) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_wallet text;
begin
  update public.users u set pin_salt = p_salt, pin_hash = p_hash
   where u.id = p_user_id
  returning u.wallet_id into v_wallet;
  if v_wallet is null then
    raise exception 'no_user';
  end if;
  delete from public.login_failures f where f.wallet_id = v_wallet;
  delete from public.otps o where o.user_id = p_user_id;
end
$$;

revoke all on function public.kyc_nid_matches(uuid, text) from public, anon, authenticated;
revoke all on function public.set_pin(uuid, text, text) from public, anon, authenticated;
grant execute on function public.kyc_nid_matches(uuid, text) to service_role;
grant execute on function public.set_pin(uuid, text, text) to service_role;
