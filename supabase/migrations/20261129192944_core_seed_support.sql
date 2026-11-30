-- Seed support (core team).
--
-- 1. record_transaction() and wallet_payment() accept an optional p_txn.created_at.
--    ONLY the seed script sets it, to replay 21 days of history through the real rules on
--    the right dates; the API never puts it in p_txn (lib/wallet/payments.ts builds p_txn
--    itself and never copies client input into it). Without it, both behave exactly as before.
--    The fraud rules measure "today", "this month" and "the last 10 minutes" from that time,
--    and the transaction row and its audit lines carry it. (Ledger lines keep their real
--    posting time; they are append-only and nothing reports on their timestamp.)
-- 2. seed_reset() wipes all test data so `npm run seed -- --reset` can rebuild it the same
--    way every time. It needs a confirmation phrase and is callable by the server role only.

create or replace function public.record_transaction(p_txn jsonb, p_entries jsonb, p_audit jsonb)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id     text := p_txn->>'id';
  v_status text := p_txn->>'status';
  v_line   jsonb;
  v_at     timestamptz := coalesce((p_txn->>'created_at')::timestamptz, now());
begin
  if v_status in ('success', 'held') and (p_entries is null or jsonb_typeof(p_entries) <> 'array') then
    raise exception 'bad entry: a % transaction needs its ledger entries', v_status;
  end if;

  insert into public.transactions (
    id, product_line, txn_type, from_user, to_user, amount, fee, delivery, channel, city, method,
    status, rule_name, reason, order_id, merchant_code, provider_ref, device, pending, created_at
  ) values (
    v_id,
    p_txn->>'product_line',
    p_txn->>'txn_type',
    nullif(p_txn->>'from_user', '')::uuid,
    nullif(p_txn->>'to_user', '')::uuid,
    (p_txn->>'amount')::integer,
    coalesce((p_txn->>'fee')::integer, 0),
    coalesce((p_txn->>'delivery')::integer, 0),
    p_txn->>'channel',
    p_txn->>'city',
    coalesce(p_txn->>'method', 'mfs'),
    v_status,
    p_txn->>'rule_name',
    p_txn->>'reason',
    (p_txn->>'order_id')::integer,
    p_txn->>'merchant_code',
    p_txn->>'provider_ref',
    p_txn->>'device',
    case when v_status = 'held' then p_entries end,
    v_at
  );

  if v_status = 'success' then
    perform public.post_transaction(v_id, p_entries);
  end if;

  for v_line in select * from jsonb_array_elements(coalesce(p_audit, '[]'::jsonb)) loop
    insert into public.audit_log (at, actor, action, txn_id, order_id, rule, detail)
    values (
      v_at,
      v_line->>'actor',
      v_line->>'action',
      v_id,
      (p_txn->>'order_id')::integer,
      v_line->>'rule',
      v_line->>'detail'
    );
  end loop;

  return v_id;
end
$$;

create or replace function public.wallet_payment(p_txn jsonb, p_entries jsonb, p_attempt jsonb, p_limits jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_id      text := p_txn->>'id';
  v_type    text := p_txn->>'txn_type';
  v_payer   uuid := (p_txn->>'from_user')::uuid;
  v_amount  integer := (p_txn->>'amount')::integer;
  v_device  text := p_txn->>'device';
  v_actor   text := p_attempt->>'actor';
  v_now     timestamptz := coalesce((p_txn->>'created_at')::timestamptz, now());
  v_today   timestamptz := public.dhaka_day_start(coalesce((p_txn->>'created_at')::timestamptz, now()));
  v_month   timestamptz := public.dhaka_month_start(coalesce((p_txn->>'created_at')::timestamptz, now()));
  v_tier    text;
  v_limit   integer;
  v_sent    bigint;
  v_count   integer;
  v_cashin  integer;
  v_first   timestamptz;
  v_rule    text;
  v_detail  text;
  v_status  text;
  v_reason  text;
begin
  -- One payment at a time per payer, so the rules see every earlier payment.
  perform pg_advisory_xact_lock(hashtext('wallet:' || v_payer::text));

  if v_type in ('send', 'merchant_pay', 'cash_out') then
    select u.tier into v_tier from public.users u where u.id = v_payer;

    -- 1. daily_send_limit (refuse)
    if v_type = 'send' then
      v_limit := coalesce((p_limits->'daily_send'->>v_tier)::integer, (p_limits->'daily_send'->>'full')::integer);
      select coalesce(sum(t.amount), 0) into v_sent from public.transactions t
       where t.from_user = v_payer and t.txn_type = 'send'
         and t.status in ('success', 'held') and t.created_at >= v_today and t.created_at <= v_now;
      if v_sent + v_amount > v_limit then
        v_rule := 'daily_send_limit';
        v_detail := format('Tk %s sent today plus Tk %s is over the Tk %s daily limit (%s tier)', v_sent, v_amount, v_limit, v_tier);
        v_status := 'failed';
        v_reason := 'Over the daily send limit. Nothing was sent.';
      end if;
    end if;

    -- 1b. monthly_send_limit (refuse)
    if v_rule is null and v_type = 'send' then
      v_limit := (p_limits->'monthly_send'->>'all')::integer;
      select coalesce(sum(t.amount), 0) into v_sent from public.transactions t
       where t.from_user = v_payer and t.txn_type = 'send'
         and t.status in ('success', 'held') and t.created_at >= v_month and t.created_at <= v_now;
      if v_sent + v_amount > v_limit then
        v_rule := 'monthly_send_limit';
        v_detail := format('Tk %s sent this month plus Tk %s is over the Tk %s monthly limit', v_sent, v_amount, v_limit);
        v_status := 'failed';
        v_reason := 'Over the monthly send limit. Nothing was sent.';
      end if;
    end if;

    -- 2. velocity (hold)
    if v_rule is null then
      select count(*) into v_count from public.transactions t
       where t.from_user = v_payer and t.txn_type in ('send', 'merchant_pay', 'cash_out')
         and t.created_at > v_now - make_interval(mins => (p_limits->'velocity'->>'window_minutes')::integer)
         and t.created_at <= v_now;
      if v_count >= (p_limits->'velocity'->>'max_attempts')::integer then
        v_rule := 'velocity';
        v_detail := format('%s payment attempts in the last %s minutes (limit %s)',
          v_count + 1, p_limits->'velocity'->>'window_minutes', p_limits->'velocity'->>'max_attempts');
        v_status := 'held';
        v_reason := 'Held for review by the ops desk. Your balance has not changed.';
      end if;
    end if;

    -- 3. cashout_after_cashin (hold)
    if v_rule is null and v_type = 'cash_out'
       and v_amount > (p_limits->'cashout_after_cashin'->>'cashout_above')::integer then
      select coalesce(max(t.amount), 0) into v_cashin from public.transactions t
       where t.to_user = v_payer and t.txn_type = 'cash_in' and t.status = 'success' and t.created_at >= v_today and t.created_at <= v_now;
      select d.first_seen into v_first from public.devices d where d.user_id = v_payer and d.device = v_device;
      if v_cashin >= (p_limits->'cashout_after_cashin'->>'cashin_min')::integer
         and (v_first is null or v_first >= v_today) then
        v_rule := 'cashout_after_cashin';
        v_detail := format('cash-out Tk %s on the day of a Tk %s cash-in, device first seen today', v_amount, v_cashin);
        v_status := 'held';
        v_reason := 'Held for review by the ops desk. Your balance has not changed.';
      end if;
    end if;
  end if;

  if v_rule is not null then
    perform public.record_transaction(
      p_txn || jsonb_build_object('status', v_status, 'rule_name', v_rule, 'reason', v_reason, 'provider_ref', null),
      case when v_status = 'held' then p_entries end,
      jsonb_build_array(
        p_attempt,
        jsonb_build_object('actor', v_actor,
                           'action', case when v_status = 'held' then 'hold_placed' else v_type || '_refused' end,
                           'rule', v_rule, 'detail', v_detail)));
    return jsonb_build_object('txn_id', v_id, 'status', v_status, 'rule', v_rule, 'reason', v_reason);
  end if;

  -- No rule fired: post. If a balance would go below zero, record a refusal instead.
  begin
    perform public.record_transaction(
      p_txn || jsonb_build_object('status', 'success'),
      p_entries,
      jsonb_build_array(
        p_attempt,
        jsonb_build_object('actor', v_actor, 'action', v_type || '_posted',
                           'detail', format('Tk %s + fee Tk %s, provider %s', v_amount, coalesce(p_txn->>'fee', '0'), p_txn->>'provider_ref'))));
    return jsonb_build_object('txn_id', v_id, 'status', 'success', 'rule', null, 'reason', null);
  exception when raise_exception then
    if sqlerrm not like 'insufficient:%' then
      raise;
    end if;
    v_reason := case when sqlerrm like 'insufficient:W-%' then 'Not enough balance in the wallet. Nothing was moved.'
                     when sqlerrm like 'insufficient:A-%' then 'The agent''s float is too low for this. Nothing was moved.'
                     else 'A balance would go below zero. Nothing was moved.' end;
    perform public.record_transaction(
      p_txn || jsonb_build_object('status', 'failed', 'reason', v_reason, 'provider_ref', null),
      null,
      jsonb_build_array(
        p_attempt,
        jsonb_build_object('actor', v_actor, 'action', v_type || '_refused', 'detail', v_reason)));
    return jsonb_build_object('txn_id', v_id, 'status', 'failed', 'rule', null, 'reason', v_reason);
  end;
end
$$;

-- Wipes every user, account, transaction, ledger line, audit line, quote, code and KYC record,
-- then re-creates the system accounts. Test data only. Needs the exact confirmation phrase.
create function public.seed_reset(p_confirm text)
returns void
language plpgsql
security definer          -- also clears kyc.kyc_checks, which the server role cannot touch directly
set search_path = ''
as $$
begin
  if p_confirm is distinct from 'reset hatbazar test data' then
    raise exception 'refused: pass the confirmation phrase to reset the test data';
  end if;

  truncate table
    public.payment_quotes, public.lookup_attempts, public.login_failures, public.otps,
    public.devices, public.ledger_entries, public.audit_log, public.transactions,
    public.accounts, kyc.kyc_checks, public.users
  restart identity cascade;

  insert into public.accounts (code, kind, name, may_go_negative) values
    ('SYS-FEE',   'fee_income',       'Fee income',                         false),
    ('SYS-ISSUE', 'issuance',         'E-money issuance (test)',            true),
    ('MFS-CLR',   'mfs_clearing',     'MFS clearing (collected for us)',    true),
    ('COD-CLR',   'cod_clearing',     'Courier cash collected (COD)',       true),
    ('SHOP-REV',  'shop_revenue',     'Hatbazar Store sales',               false),
    ('SHOP-DLV',  'delivery_income',  'Hatbazar Store delivery income',     false),
    ('MKT-DLV',   'delivery_income',  'Bazar delivery income',              false),
    ('ESCROW',    'escrow',           'Bazar escrow (buyer funds held)',    false);
end
$$;

revoke all on function public.seed_reset(text) from public, anon, authenticated;
grant execute on function public.seed_reset(text) to service_role;
