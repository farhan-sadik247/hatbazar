-- Group 1: the fourth wallet rule, amount_spike (hold). The memo's "AI rule".
--
-- A payment (send, merchant pay, cash-out) of Tk 5,000 or more that is over 3x the wallet's
-- average successful payment in the previous 7 days, when it made at least 3 payments in
-- those 7 days. Thresholds come from lib/wallet/rules.ts (p_limits->'amount_spike').
--
-- Re-creates wallet_payment() exactly as in core_seed_support.sql, plus rule 4 after the
-- other three, so the earlier rules still decide first. The per-payer lock, the seed-only
-- created_at and the insufficient-balance refusal are unchanged.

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
  v_n       integer;
  v_avg     numeric;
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
    -- 4. amount_spike (hold): a big payment far above this wallet's normal size.
    --    Tk 5,000 or more AND over 3x the average of its successful payments in the 7 days
    --    before this one, counted only when there were at least 3 of them (a new wallet has
    --    no "normal" yet). The memo's "AI rule": a per-wallet baseline instead of one fixed limit.
    if v_rule is null and v_amount >= (p_limits->'amount_spike'->>'floor')::integer then
      select count(*), avg(t.amount) into v_n, v_avg from public.transactions t
       where t.from_user = v_payer and t.txn_type in ('send', 'merchant_pay', 'cash_out')
         and t.status = 'success'
         and t.created_at >= v_now - make_interval(days => (p_limits->'amount_spike'->>'days')::integer)
         and t.created_at < v_now;
      if v_n >= (p_limits->'amount_spike'->>'min_payments')::integer
         and v_amount > (p_limits->'amount_spike'->>'multiple')::numeric * v_avg then
        v_rule := 'amount_spike';
        v_detail := format('Tk %s is %sx this wallet''s %s-day average of Tk %s (%s payments)',
          v_amount, round(v_amount / v_avg, 1), p_limits->'amount_spike'->>'days', round(v_avg), v_n);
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
