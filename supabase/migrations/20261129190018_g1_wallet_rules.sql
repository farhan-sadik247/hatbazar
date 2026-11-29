-- Group 1 (wallet): the three fraud rules, and the ops desk's hold review.
--
-- wallet_payment() evaluates the rules and records the payment in ONE step, under a
-- per-payer lock, so two payments sent at the same moment cannot both slip under a limit.
--
--   daily_send_limit      send     today's (Dhaka day) successful + held sends + this amount
--                                  > limit for the payer's tier                     -> REFUSE
--   monthly_send_limit    send     this calendar month's (Dhaka) successful + held sends
--                                  + this amount > monthly limit                    -> REFUSE
--   velocity              send, merchant_pay, cash_out
--                                  >= max attempts (any status) in the window       -> HOLD
--   cashout_after_cashin  cash_out amount > cashout_above, a successful cash-in of at least
--                                  cashin_min to this wallet today, from a device first
--                                  seen today (or never seen)                       -> HOLD
-- Rules run in that order; the first that fires decides. Agent cash-in is not checked.
-- Otherwise the entries post; if a balance would go below zero the payment is recorded
-- as refused (no rule) instead.
--
-- release_hold() / reject_hold(): the ops desk's decision on a held payment.

-- Start of the calendar month in Bangladesh time (UTC+6), as a timestamptz.
create function public.dhaka_month_start(p_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select (date_trunc('month', (p_at at time zone 'UTC') + interval '6 hours') - interval '6 hours') at time zone 'UTC';
$$;

-- Start of "today" in Bangladesh time (UTC+6, no daylight saving), as a timestamptz.
create function public.dhaka_day_start(p_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select (date_trunc('day', (p_at at time zone 'UTC') + interval '6 hours') - interval '6 hours') at time zone 'UTC';
$$;

-- p_txn    : transaction fields as for record_transaction(), WITHOUT status (decided here)
-- p_entries: the ledger entries if the payment goes through
-- p_attempt: the "<type>_attempt" audit line
-- p_limits : {"daily_send":{"full":25000,"basic":5000},"monthly_send":{"all":300000},
--             "velocity":{"max_attempts":5,"window_minutes":10},
--             "cashout_after_cashin":{"cashout_above":5000,"cashin_min":10000}}
-- Returns {"txn_id","status","rule","reason"}.
create function public.wallet_payment(p_txn jsonb, p_entries jsonb, p_attempt jsonb, p_limits jsonb)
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
  v_today   timestamptz := public.dhaka_day_start(now());
  v_month   timestamptz := public.dhaka_month_start(now());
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
         and t.status in ('success', 'held') and t.created_at >= v_today;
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
         and t.status in ('success', 'held') and t.created_at >= v_month;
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
         and t.created_at > now() - make_interval(mins => (p_limits->'velocity'->>'window_minutes')::integer);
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
       where t.to_user = v_payer and t.txn_type = 'cash_in' and t.status = 'success' and t.created_at >= v_today;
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

-- Ops desk releases a held payment: the stored entries post now (balances are checked again).
create function public.release_hold(p_txn_id text, p_actor text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.transactions%rowtype;
begin
  select * into v from public.transactions t where t.id = p_txn_id for update;
  if not found then
    raise exception 'not_found: %', p_txn_id;
  end if;
  if v.status <> 'held' then
    raise exception 'not_held: % is %', p_txn_id, v.status;
  end if;
  perform public.post_transaction(p_txn_id, v.pending);
  update public.transactions t
     set status = 'success',
         reason = format('Released by the ops desk after review (rule %s).', v.rule_name),
         updated_at = now()
   where t.id = p_txn_id;
  insert into public.audit_log (actor, action, txn_id, order_id, rule, detail)
  values (p_actor, 'hold_released', p_txn_id, v.order_id, v.rule_name, 'stored entries posted');
end
$$;

-- Ops desk rejects a held payment: nothing posts.
create function public.reject_hold(p_txn_id text, p_actor text, p_note text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.transactions%rowtype;
begin
  select * into v from public.transactions t where t.id = p_txn_id for update;
  if not found then
    raise exception 'not_found: %', p_txn_id;
  end if;
  if v.status <> 'held' then
    raise exception 'not_held: % is %', p_txn_id, v.status;
  end if;
  update public.transactions t
     set status = 'failed',
         reason = format('Rejected by the ops desk after review (rule %s). Nothing moved.', v.rule_name),
         updated_at = now()
   where t.id = p_txn_id;
  insert into public.audit_log (actor, action, txn_id, order_id, rule, detail)
  values (p_actor, 'hold_rejected', p_txn_id, v.order_id, v.rule_name, coalesce(nullif(trim(p_note), ''), 'ledger untouched'));
end
$$;

revoke all on function public.dhaka_day_start(timestamptz) from public, anon, authenticated;
revoke all on function public.dhaka_month_start(timestamptz) from public, anon, authenticated;
revoke all on function public.wallet_payment(jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.release_hold(text, text) from public, anon, authenticated;
revoke all on function public.reject_hold(text, text, text) from public, anon, authenticated;
grant execute on function public.dhaka_day_start(timestamptz) to service_role;
grant execute on function public.dhaka_month_start(timestamptz) to service_role;
grant execute on function public.wallet_payment(jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.release_hold(text, text) to service_role;
grant execute on function public.reject_hold(text, text, text) to service_role;
