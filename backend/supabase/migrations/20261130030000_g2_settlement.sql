-- Group 2: merchant settlement.
--
-- settle_merchant() moves a shop's unsettled takings (MU-<wallet>) to its settled balance
-- (MS-<wallet>), less the settlement fee, which goes to SYS-FEE:
--     debit  MU-<wallet>  amount
--     credit MS-<wallet>  amount - fee
--     credit SYS-FEE      fee            (left out when the fee rounds to 0)
-- It can only move money between the shop's OWN two accounts; the posting goes through
-- record_transaction() and post_transaction() like every other payment.
--
-- p_wallet_id : the shop's wallet id (role merchant)
-- p_amount    : the amount the merchant saw on the preview, or null = everything unsettled
--               (ops desk "settle all shops" and the evening job)
-- p_fee_pct   : settlement fee in percent (lib/merchant/fees.ts), rounded to whole taka
-- p_txn       : {"id", "channel", "created_at" (seed scripts only)}
-- p_actor     : wallet id of whoever pressed the button, or 'system' for the evening job
--
-- Returns {"status": "success", "txn_id", "amount", "fee", "net"}
--      or {"status": "nothing"} (nothing to settle; writes a settlement_refused audit line).
-- Errors: 'not_merchant:<wallet>', 'settle_changed:<unsettled now>' when p_amount is more than
-- what is unsettled (someone settled in between), and those of record_transaction().

create function public.settle_merchant(p_wallet_id text, p_amount integer, p_fee_pct numeric, p_txn jsonb, p_actor text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user     uuid;
  v_city     text;
  v_mu       text := 'MU-' || p_wallet_id;
  v_ms       text := 'MS-' || p_wallet_id;
  v_unsettled bigint;
  v_amount   integer;
  v_fee      integer;
  v_at       timestamptz := coalesce((p_txn->>'created_at')::timestamptz, now());
  v_entries  jsonb;
begin
  select u.id, u.city into v_user, v_city from public.users u where u.wallet_id = p_wallet_id and u.role = 'merchant';
  if v_user is null then
    raise exception 'not_merchant:%', p_wallet_id using errcode = 'P0001';
  end if;
  if p_fee_pct is null or p_fee_pct < 0 or p_fee_pct >= 100 then
    raise exception 'bad fee: %', p_fee_pct using errcode = 'P0001';
  end if;

  -- One settlement at a time per shop, so two clicks cannot both settle the same takings.
  perform pg_advisory_xact_lock(hashtext('settle:' || v_user::text));

  select coalesce(sum(l.credit - l.debit), 0) into v_unsettled from public.ledger_entries l where l.account = v_mu;

  if v_unsettled <= 0 then
    insert into public.audit_log (at, actor, action, detail)
    values (v_at, p_actor, 'settlement_refused', format('M-%s: no unsettled takings', p_wallet_id));
    return jsonb_build_object('status', 'nothing');
  end if;
  if p_amount is not null and (p_amount <= 0 or p_amount > v_unsettled) then
    raise exception 'settle_changed:%', v_unsettled using errcode = 'P0001';
  end if;

  v_amount := coalesce(p_amount, v_unsettled);
  v_fee := round(v_amount * p_fee_pct / 100);

  v_entries := jsonb_build_array(
    jsonb_build_object('account', v_mu, 'debit', v_amount, 'credit', 0),
    jsonb_build_object('account', v_ms, 'debit', 0, 'credit', v_amount - v_fee));
  if v_fee > 0 then
    v_entries := v_entries || jsonb_build_array(jsonb_build_object('account', 'SYS-FEE', 'debit', 0, 'credit', v_fee));
  end if;

  perform public.record_transaction(
    jsonb_build_object(
      'id', p_txn->>'id', 'product_line', 'merchant', 'txn_type', 'settlement',
      'from_user', v_user, 'to_user', v_user, 'amount', v_amount, 'fee', v_fee,
      'channel', coalesce(p_txn->>'channel', 'web'), 'city', v_city, 'status', 'success',
      'merchant_code', 'M-' || p_wallet_id, 'created_at', v_at),
    v_entries,
    jsonb_build_array(jsonb_build_object(
      'actor', p_actor, 'action', 'settlement_posted',
      'detail', format('M-%s: Tk %s takings, fee Tk %s (%s%%), Tk %s to the settled balance%s',
        p_wallet_id, v_amount, v_fee, p_fee_pct, v_amount - v_fee,
        case when v_amount < v_unsettled then format(' (Tk %s still unsettled)', v_unsettled - v_amount) else '' end))));

  return jsonb_build_object('status', 'success', 'txn_id', p_txn->>'id', 'amount', v_amount, 'fee', v_fee, 'net', v_amount - v_fee);
end
$$;

revoke all on function public.settle_merchant(text, integer, numeric, jsonb, text) from public, anon, authenticated;
grant execute on function public.settle_merchant(text, integer, numeric, jsonb, text) to service_role;
