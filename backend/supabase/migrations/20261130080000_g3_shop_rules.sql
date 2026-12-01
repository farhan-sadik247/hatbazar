-- Groups 3 + 4, part 5: the shop rules.
--
--   high_cod          (hold)  A cash-on-delivery order above the limit (Tk 5,000) is `held` at checkout,
--                             with a held `checkout` row (no money: COD cash posts at delivery).
--   checkout_velocity (hold)  At capture, if the buyer made 5 or more other payment attempts in the
--                             10 minutes before this one, the checkout is held with its entries stored.
--   amount_mismatch   (refuse) already enforced by capture_payment() since part 2.
-- Thresholds come from lib/shop/rules.ts (p_rules). Called without p_rules, the functions skip the
-- holds (older callers and tests keep working).
--
-- release_hold() / reject_hold() (the ops holds desk, shared with Group 1) now also move the linked
-- order: release → MFS paid / COD placed; reject → cancelled and the stock goes back.

drop function public.place_order(uuid, text, text, text, text, text, jsonb, timestamptz);
drop function public.capture_payment(integer, uuid, text, jsonb);

create function public.place_order(
  p_buyer uuid, p_store text, p_method text, p_city text, p_address text, p_channel text,
  p_fees jsonb, p_at timestamptz default null, p_rules jsonb default null, p_txn_id text default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_at        timestamptz := coalesce(p_at, now());
  v_wallet    text;
  v_line      record;
  v_lines     integer := 0;
  v_subtotal  integer := 0;
  v_sellers   integer;
  v_seller    uuid;
  v_delivery  integer;
  v_cod       integer;
  v_comm      integer := 0;
  v_order     public.orders%rowtype;
  v_held      boolean := false;
begin
  -- Same lock as bag_set(): the bag cannot change while it is being checked out.
  perform pg_advisory_xact_lock(hashtext('bag:' || p_buyer::text));
  select u.wallet_id into v_wallet from public.users u where u.id = p_buyer;

  -- Lock the products in id order (no deadlocks between two checkouts) and check each line.
  for v_line in
    select p.id, p.name, p.price, p.stock, p.active, p.seller_id, c.qty
      from public.cart_items c
      join public.products p on p.id = c.product_id
     where c.user_id = p_buyer and p.store = p_store
     order by p.id
       for update of p
  loop
    if not v_line.active then
      raise exception 'not_on_sale:%', v_line.name using errcode = 'P0001';
    end if;
    if v_line.stock < v_line.qty then
      raise exception 'stock:%:%', v_line.name, v_line.stock using errcode = 'P0001';
    end if;
    v_lines := v_lines + 1;
    v_subtotal := v_subtotal + v_line.price * v_line.qty;
  end loop;
  if v_lines = 0 then
    raise exception 'bag_empty' using errcode = 'P0001';
  end if;

  if p_store = 'market' then
    select count(distinct p.seller_id), min(p.seller_id::text)::uuid into v_sellers, v_seller
      from public.cart_items c join public.products p on p.id = c.product_id
     where c.user_id = p_buyer and p.store = 'market';
    if v_sellers <> 1 then
      raise exception 'two_sellers' using errcode = 'P0001';
    end if;
    v_comm := round(v_subtotal * (p_fees->>'commission_pct')::numeric / 100);
  end if;

  v_delivery := coalesce((p_fees->'delivery'->>p_city)::integer, (p_fees->'delivery'->>'other')::integer);
  v_cod := case when p_method = 'cod' then (p_fees->>'cod_fee')::integer else 0 end;

  -- high_cod (hold): a cash-on-delivery order above the limit waits for the ops desk.
  v_held := p_method = 'cod' and p_rules is not null
            and v_subtotal + v_delivery + v_cod > (p_rules->>'high_cod_above')::integer;
  if v_held and p_txn_id is null then
    raise exception 'bad call: a transaction id is needed to hold an order' using errcode = 'P0001';
  end if;

  insert into public.orders (store, buyer_id, seller_id, subtotal, delivery, cod_fee, commission, total,
                             method, status, city, address, channel, created_at)
  values (p_store, p_buyer, v_seller, v_subtotal, v_delivery, v_cod, v_comm, v_subtotal + v_delivery + v_cod,
          p_method, case when p_method = 'mfs' then 'pending_payment' when v_held then 'held' else 'placed' end,
          p_city, p_address, p_channel, v_at)
  returning * into v_order;

  insert into public.order_items (order_id, product_id, name, price, qty)
  select v_order.id, p.id, p.name, p.price, c.qty
    from public.cart_items c join public.products p on p.id = c.product_id
   where c.user_id = p_buyer and p.store = p_store;

  -- Reserve the stock (given back on cancel, refund or reject in part 3).
  update public.products p set stock = p.stock - c.qty
    from public.cart_items c
   where c.user_id = p_buyer and c.product_id = p.id and p.store = p_store;

  delete from public.cart_items c
   using public.products p
   where c.user_id = p_buyer and p.id = c.product_id and p.store = p_store;

  insert into public.order_events (order_id, at, status, actor, note)
  values (v_order.id, v_at, v_order.status, v_wallet,
          case when p_method = 'mfs' then 'waiting for payment' when v_held then 'held for review: high_cod' else 'cash on delivery' end);
  insert into public.audit_log (at, actor, action, order_id, detail)
  values (v_at, v_wallet, 'order_placed', v_order.id,
          format('%s order, %s, Tk %s goods + Tk %s delivery%s = Tk %s, %s',
                 case when p_store = 'shop' then 'Store' else 'Bazar' end, upper(p_method),
                 v_subtotal, v_delivery,
                 case when v_cod > 0 then format(' + Tk %s COD', v_cod) else '' end,
                 v_order.total, p_city));

  if v_held then
    -- A held checkout row (no money: COD cash posts at delivery), so the hold shows on the ops
    -- holds desk and in the export, like every other rule.
    perform public.record_transaction(
      jsonb_build_object(
        'id', p_txn_id, 'product_line', p_store, 'txn_type', 'checkout',
        'from_user', p_buyer, 'to_user', v_seller, 'amount', v_order.total, 'fee', 0,
        'delivery', v_delivery, 'channel', p_channel, 'city', p_city, 'method', 'cod',
        'status', 'held', 'rule_name', 'high_cod',
        'reason', 'Held for review by the ops desk: a large cash-on-delivery order. Nothing is charged.',
        'order_id', v_order.id, 'created_at', v_at),
      '[]'::jsonb,
      jsonb_build_array(jsonb_build_object('actor', v_wallet, 'action', 'hold_placed', 'rule', 'high_cod',
        'detail', format('cash-on-delivery order Tk %s is over the Tk %s limit', v_order.total, p_rules->>'high_cod_above'))));
  end if;

  return to_jsonb(v_order);
end
$$;

create function public.capture_payment(p_order integer, p_buyer uuid, p_payment text, p_txn jsonb, p_rules jsonb default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_at      timestamptz := coalesce((p_txn->>'created_at')::timestamptz, now());
  v_o       public.orders%rowtype;
  v_p       public.payments%rowtype;
  v_wallet  text;
  v_base    jsonb;
  v_entries jsonb;
  v_reason  text;
  v_count   integer;
begin
  select * into v_o from public.orders o where o.id = p_order and o.buyer_id = p_buyer for update;
  if v_o.id is null then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  select * into v_p from public.payments p where p.id = p_payment and p.order_id = p_order and p.payer_id = p_buyer for update;
  if v_p.id is null then
    raise exception 'payment_not_found' using errcode = 'P0001';
  end if;
  if v_p.captured_at is not null then
    raise exception 'payment_used' using errcode = 'P0001';
  end if;
  if v_o.status <> 'pending_payment' then
    raise exception 'order_state:%', v_o.status using errcode = 'P0001';
  end if;
  if v_p.status = 'created' then
    raise exception 'payment_not_decided' using errcode = 'P0001';
  end if;

  update public.payments set captured_at = v_at where id = v_p.id;
  select u.wallet_id into v_wallet from public.users u where u.id = p_buyer;

  v_base := jsonb_build_object(
    'id', p_txn->>'id', 'product_line', v_o.store, 'txn_type', 'checkout',
    'from_user', v_o.buyer_id, 'to_user', v_o.seller_id, 'amount', v_o.total, 'fee', v_o.cod_fee,
    'delivery', v_o.delivery, 'channel', coalesce(p_txn->>'channel', v_o.channel), 'city', v_o.city,
    'method', 'mfs', 'order_id', v_o.id, 'provider_ref', v_p.id, 'created_at', v_at);

  if v_p.status = 'declined' then
    v_reason := 'The payment service declined the payment. Nothing was taken; pay again.';
    perform public.record_transaction(
      v_base || jsonb_build_object('status', 'failed', 'reason', v_reason), null,
      jsonb_build_array(jsonb_build_object('actor', v_wallet, 'action', 'payment_failed',
        'detail', format('%s declined (%s)', v_p.id, coalesce(v_p.reason, 'declined')))));
    return jsonb_build_object('status', 'failed', 'txn_id', p_txn->>'id', 'rule', null, 'reason', v_reason, 'order_status', v_o.status);
  end if;

  if v_p.approved_amount is distinct from v_o.total then
    v_reason := format('The payment service approved Tk %s but the order total is Tk %s. Nothing was taken; pay again.',
                       v_p.approved_amount, v_o.total);
    perform public.record_transaction(
      v_base || jsonb_build_object('status', 'failed', 'rule_name', 'amount_mismatch', 'reason', v_reason), null,
      jsonb_build_array(jsonb_build_object('actor', v_wallet, 'action', 'payment_rejected', 'rule', 'amount_mismatch',
        'detail', format('%s approved Tk %s, order total Tk %s', v_p.id, v_p.approved_amount, v_o.total))));
    return jsonb_build_object('status', 'failed', 'txn_id', p_txn->>'id', 'rule', 'amount_mismatch', 'reason', v_reason, 'order_status', v_o.status);
  end if;

  if v_o.store = 'shop' then
    v_entries := jsonb_build_array(
      jsonb_build_object('account', 'MFS-CLR', 'debit', v_o.total, 'credit', 0),
      jsonb_build_object('account', 'SHOP-REV', 'debit', 0, 'credit', v_o.subtotal),
      jsonb_build_object('account', 'SHOP-DLV', 'debit', 0, 'credit', v_o.delivery));
  else
    v_entries := jsonb_build_array(
      jsonb_build_object('account', 'MFS-CLR', 'debit', v_o.total, 'credit', 0),
      jsonb_build_object('account', 'ESCROW', 'debit', 0, 'credit', v_o.total));
  end if;

  v_entries := (select jsonb_agg(e) from jsonb_array_elements(v_entries) e where (e->>'debit')::int + (e->>'credit')::int > 0);

  -- checkout_velocity (hold): this buyer made max_attempts or more other payment attempts in the
  -- window before this one. The entries are stored; the ops desk releases (posts, order paid) or rejects.
  if p_rules is not null then
    select count(*) into v_count from public.payments p
     where p.payer_id = p_buyer and p.id <> v_p.id
       and p.created_at > v_p.created_at - make_interval(mins => (p_rules->>'velocity_window_minutes')::integer)
       and p.created_at <= v_p.created_at;
    if v_count >= (p_rules->>'velocity_max_attempts')::integer then
      v_reason := 'Held for review by the ops desk. Nothing is taken until it is released.';
      perform public.record_transaction(
        v_base || jsonb_build_object('status', 'held', 'rule_name', 'checkout_velocity', 'reason', v_reason),
        v_entries,
        jsonb_build_array(jsonb_build_object('actor', v_wallet, 'action', 'hold_placed', 'rule', 'checkout_velocity',
          'detail', format('%s payment attempts in %s minutes (limit %s)', v_count + 1,
                           p_rules->>'velocity_window_minutes', p_rules->>'velocity_max_attempts'))));
      update public.orders set status = 'held', updated_at = v_at where id = v_o.id;
      insert into public.order_events (order_id, at, status, actor, note)
      values (v_o.id, v_at, 'held', 'system', 'held for review: checkout_velocity');
      return jsonb_build_object('status', 'held', 'txn_id', p_txn->>'id', 'rule', 'checkout_velocity', 'reason', v_reason, 'order_status', 'held');
    end if;
  end if;

  perform public.record_transaction(
    v_base || jsonb_build_object('status', 'success'),
    v_entries,
    jsonb_build_array(
      jsonb_build_object('actor', v_wallet, 'action', 'payment_validated',
        'detail', format('%s approved Tk %s = order total', v_p.id, v_p.approved_amount)),
      jsonb_build_object('actor', 'system', 'action', 'order_paid',
        'detail', case when v_o.store = 'market' then format('Tk %s held in escrow until delivery', v_o.total)
                       else format('Tk %s goods + Tk %s delivery', v_o.subtotal, v_o.delivery) end)));

  update public.orders set status = 'paid', txn_id = p_txn->>'id', updated_at = v_at where id = v_o.id;
  insert into public.order_events (order_id, at, status, actor, note)
  values (v_o.id, v_at, 'paid', 'system', format('payment %s validated by the server', v_p.id));
  return jsonb_build_object('status', 'success', 'txn_id', p_txn->>'id', 'rule', null, 'reason', null, 'order_status', 'paid');
end
$$;

create or replace function public.release_hold(p_txn_id text, p_actor text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.transactions%rowtype;
  v_o public.orders%rowtype;
begin
  select * into v from public.transactions t where t.id = p_txn_id for update;
  if not found then
    raise exception 'not_found: %', p_txn_id;
  end if;
  if v.status <> 'held' then
    raise exception 'not_held: % is %', p_txn_id, v.status;
  end if;
  -- A high_cod hold stores no entries (COD cash posts at delivery): nothing to post.
  if jsonb_array_length(coalesce(v.pending, '[]'::jsonb)) > 0 then
    perform public.post_transaction(p_txn_id, v.pending);
  end if;
  update public.transactions t
     set status = 'success',
         reason = format('Released by the ops desk after review (rule %s).', v.rule_name),
         updated_at = now()
   where t.id = p_txn_id;
  insert into public.audit_log (actor, action, txn_id, order_id, rule, detail)
  values (p_actor, 'hold_released', p_txn_id, v.order_id, v.rule_name,
          case when jsonb_array_length(coalesce(v.pending, '[]'::jsonb)) > 0 then 'stored entries posted' else 'order goes ahead (nothing to post)' end);

  -- Shop holds: the held order goes ahead (MFS → paid, COD → placed).
  if v.order_id is not null then
    select * into v_o from public.orders o where o.id = v.order_id for update;
    if v_o.status = 'held' then
      update public.orders
         set status = case when v_o.method = 'mfs' then 'paid' else 'placed' end,
             txn_id = case when v_o.method = 'mfs' then p_txn_id else txn_id end,
             updated_at = now()
       where id = v_o.id;
      insert into public.order_events (order_id, status, actor, note)
      values (v_o.id, case when v_o.method = 'mfs' then 'paid' else 'placed' end, p_actor,
              format('released by the ops desk (rule %s)', v.rule_name));
    end if;
  end if;
end
$$;

create or replace function public.reject_hold(p_txn_id text, p_actor text, p_note text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.transactions%rowtype;
  v_o public.orders%rowtype;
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

  -- Shop holds: the held order is cancelled and its stock goes back.
  if v.order_id is not null then
    select * into v_o from public.orders o where o.id = v.order_id for update;
    if v_o.status = 'held' then
      perform public.order_return_stock(v_o.id);
      update public.orders set status = 'cancelled', updated_at = now() where id = v_o.id;
      insert into public.order_events (order_id, status, actor, note)
      values (v_o.id, 'cancelled', p_actor, format('rejected by the ops desk (rule %s), stock returned', v.rule_name));
    end if;
  end if;
end
$$;

revoke all on function public.place_order(uuid, text, text, text, text, text, jsonb, timestamptz, jsonb, text) from public, anon, authenticated;
revoke all on function public.capture_payment(integer, uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(uuid, text, text, text, text, text, jsonb, timestamptz, jsonb, text) to service_role;
grant execute on function public.capture_payment(integer, uuid, text, jsonb, jsonb) to service_role;
