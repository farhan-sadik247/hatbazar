-- Each transaction id can be posted to the ledger once, and only once.
--
-- Found by security review of core_foundation: post_transaction() accepted the same
-- p_txn_id twice, so a repeated call (a double-clicked "Release hold", a retried request)
-- would have moved the money twice. This version:
--   1. locks the transactions row, so two calls for the same id run one after the other;
--   2. refuses an id with no transactions row, or one already marked 'failed';
--   3. refuses an id that already has ledger lines ('already posted: <id>').

create or replace function public.post_transaction(p_txn_id text, p_entries jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status  text;
  v_debit   bigint;
  v_credit  bigint;
  v_row     record;
  v_balance bigint;
  v_may_neg boolean;
begin
  -- 1. the transaction must exist; lock it so a second call for the same id waits here
  select t.status into v_status from public.transactions t where t.id = p_txn_id for update;
  if not found then
    raise exception 'bad entry: no transaction %', p_txn_id;
  end if;
  if v_status = 'failed' then
    raise exception 'bad entry: transaction % is failed and cannot post', p_txn_id;
  end if;

  -- 2. post once only
  if exists (select 1 from public.ledger_entries l where l.txn_id = p_txn_id) then
    raise exception 'already posted: %', p_txn_id;
  end if;

  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'bad entry: entries must be a non-empty array';
  end if;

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

revoke all on function public.post_transaction(text, jsonb) from public, anon, authenticated;
grant execute on function public.post_transaction(text, jsonb) to service_role;
