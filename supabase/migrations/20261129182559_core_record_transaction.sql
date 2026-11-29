-- record_transaction(): the one call every product uses to record a payment.
--
-- In ONE database transaction it:
--   1. inserts the transactions row,
--   2. if status = 'success', posts the ledger entries through post_transaction()
--      (balanced, known accounts, no overspend, posted once),
--      if status = 'held', stores the entries in transactions.pending (posted only on release),
--      if status = 'failed', posts nothing,
--   3. appends the audit lines, each tagged with the transaction id.
-- If any part fails, nothing is kept: no "successful" row without its money, no orphan audit line.
--
-- p_txn   : {"id","product_line","txn_type","from_user","to_user","amount","fee","delivery",
--            "channel","city","method","status","rule_name","reason","order_id",
--            "merchant_code","provider_ref","device"}
-- p_entries: [{"account","debit","credit"}, …]   (required for success and held)
-- p_audit : [{"actor","action","rule","detail"}, …]
-- Errors: those of post_transaction(), plus 'bad entry: …' and a duplicate-key error if the id is taken
-- (the caller generates a new id and retries).

create function public.record_transaction(p_txn jsonb, p_entries jsonb, p_audit jsonb)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id     text := p_txn->>'id';
  v_status text := p_txn->>'status';
  v_line   jsonb;
begin
  if v_status in ('success', 'held') and (p_entries is null or jsonb_typeof(p_entries) <> 'array') then
    raise exception 'bad entry: a % transaction needs its ledger entries', v_status;
  end if;

  insert into public.transactions (
    id, product_line, txn_type, from_user, to_user, amount, fee, delivery, channel, city, method,
    status, rule_name, reason, order_id, merchant_code, provider_ref, device, pending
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
    case when v_status = 'held' then p_entries end
  );

  if v_status = 'success' then
    perform public.post_transaction(v_id, p_entries);
  end if;

  for v_line in select * from jsonb_array_elements(coalesce(p_audit, '[]'::jsonb)) loop
    insert into public.audit_log (actor, action, txn_id, order_id, rule, detail)
    values (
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

revoke all on function public.record_transaction(jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.record_transaction(jsonb, jsonb, jsonb) to service_role;
