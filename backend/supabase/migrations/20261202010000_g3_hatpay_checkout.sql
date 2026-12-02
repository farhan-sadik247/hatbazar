-- Groups 3 + 4, part 7: pay a Store or Bazar order from the buyer's HatPay wallet.
--
-- A third payment method next to Test MFS and cash on delivery: `hatpay`. The buyer places the
-- order (status pending_payment, like MFS), sees the total and their balance, then confirms with
-- their HatPay PIN (checked by the API, same wrong-PIN limits as sign-in). pay_order_hatpay()
-- then takes the total straight from the wallet in ONE database step:
--   Store:  debit W-<buyer> total · credit SHOP-REV goods · credit SHOP-DLV delivery
--   Bazar:  debit W-<buyer> total · credit ESCROW total (the seller is paid on delivery, as for MFS)
-- No MFS is involved, so MFS-CLR is not touched and there is no `payments` row.
--
-- Rules:
--   checkout_velocity (hold)  the shop rule, now counting ALL of the buyer's payment attempts:
--                             Test MFS payments created + HatPay checkout attempts (both methods).
--   not enough balance        refused (failed checkout row, nothing moved, order still waiting).
--   The wallet's own rules (velocity, amount_spike) count wallet payments only and do not see
--   shop checkouts (unchanged, see docs/group-3-4-store-bazar/CONTROLS.md).
--
-- Also changed here, for the new method:
--   orders.method, transactions.method   allow 'hatpay'
--   place_order()       a hatpay order waits for payment like an MFS order
--   capture_payment()   checkout_velocity counts HatPay attempts too (otherwise unchanged)
--   refund_order()      a hatpay order is refunded back to the buyer's wallet (credit W-<buyer>)
--   release_hold()      a released hatpay checkout marks the order paid, like MFS
--   reconciliation()    mfs_clearing, payments_match, escrow and store_revenue know about hatpay
-- advance_order() and cancel_order() need no change: they already treat every non-COD order alike.

alter table public.orders drop constraint orders_method_check;
alter table public.orders add constraint orders_method_check check (method in ('mfs', 'cod', 'hatpay'));
alter table public.transactions drop constraint transactions_method_check;
alter table public.transactions add constraint transactions_method_check check (method in ('mfs', 'cod', 'hatpay'));

------------------------------------------------------------------------------
-- shop_payment_attempts: the buyer's payment attempts in (p_from, p_to], both methods.
-- Used by checkout_velocity at MFS capture and at HatPay payment.
------------------------------------------------------------------------------
create function public.shop_payment_attempts(p_buyer uuid, p_from timestamptz, p_to timestamptz)
returns integer
language sql
stable
set search_path = ''
as $$
  select (select count(*) from public.payments p
           where p.payer_id = p_buyer and p.created_at > p_from and p.created_at <= p_to)::integer
       + (select count(*) from public.transactions t
           where t.from_user = p_buyer and t.txn_type = 'checkout' and t.method = 'hatpay'
             and t.created_at > p_from and t.created_at <= p_to)::integer;
$$;

------------------------------------------------------------------------------
-- place_order: as in g3_shop_rules.sql; a hatpay order starts as pending_payment.
------------------------------------------------------------------------------
create or replace function public.place_order(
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
  v_pay_first boolean := p_method in ('mfs', 'hatpay');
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
          p_method, case when v_pay_first then 'pending_payment' when v_held then 'held' else 'placed' end,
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
          case when p_method = 'mfs' then 'waiting for payment'
               when p_method = 'hatpay' then 'waiting for payment from the HatPay wallet'
               when v_held then 'held for review: high_cod' else 'cash on delivery' end);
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

------------------------------------------------------------------------------
-- capture_payment: as in g3_shop_rules.sql; checkout_velocity now also counts HatPay attempts.
------------------------------------------------------------------------------
create or replace function public.capture_payment(p_order integer, p_buyer uuid, p_payment text, p_txn jsonb, p_rules jsonb default null)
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

  v_entries := public.nonzero_entries(v_entries);

  -- checkout_velocity (hold): this buyer made max_attempts or more OTHER payment attempts (Test MFS
  -- payments or HatPay checkouts) in the window up to this payment. The entries are stored; the ops
  -- desk releases (posts, order paid) or rejects.
  if p_rules is not null then
    v_count := public.shop_payment_attempts(
                 p_buyer, v_p.created_at - make_interval(mins => (p_rules->>'velocity_window_minutes')::integer), v_p.created_at)
               - 1;  -- this payment itself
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

------------------------------------------------------------------------------
-- pay_order_hatpay(p_order, p_buyer, p_txn, p_rules)
-- The ONLY place a hatpay order becomes paid. The API has already checked the buyer's PIN.
-- p_txn: {"id", "channel", "device", "created_at" (seed only)}
-- Returns {"status": "success"|"failed"|"held", "txn_id", "rule", "reason", "order_status"}.
-- Errors: 'order_not_found', 'not_hatpay:<method>', 'order_state:<status>', 'no_wallet',
-- and those of record_transaction().
------------------------------------------------------------------------------
create function public.pay_order_hatpay(p_order integer, p_buyer uuid, p_txn jsonb, p_rules jsonb default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_at      timestamptz := coalesce((p_txn->>'created_at')::timestamptz, now());
  v_o       public.orders%rowtype;
  v_wallet  text;
  v_role    text;
  v_account text;
  v_payee   text;
  v_base    jsonb;
  v_entries jsonb;
  v_attempt jsonb;
  v_reason  text;
  v_count   integer;
begin
  -- Same per-payer lock as wallet_payment(): one payment from this wallet at a time, so the
  -- balance and the rules see every earlier payment.
  perform pg_advisory_xact_lock(hashtext('wallet:' || p_buyer::text));

  select * into v_o from public.orders o where o.id = p_order and o.buyer_id = p_buyer for update;
  if v_o.id is null then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_o.method <> 'hatpay' then
    raise exception 'not_hatpay:%', v_o.method using errcode = 'P0001';
  end if;
  if v_o.status <> 'pending_payment' then
    raise exception 'order_state:%', v_o.status using errcode = 'P0001';
  end if;

  select u.wallet_id, u.role into v_wallet, v_role from public.users u where u.id = p_buyer;
  v_account := 'W-' || v_wallet;
  if v_role is distinct from 'customer' or not exists (select 1 from public.accounts a where a.code = v_account) then
    raise exception 'no_wallet' using errcode = 'P0001';
  end if;

  v_payee := case when v_o.store = 'shop' then 'Hatbazar Store' else 'Bazar escrow' end;
  v_base := jsonb_build_object(
    'id', p_txn->>'id', 'product_line', v_o.store, 'txn_type', 'checkout',
    'from_user', v_o.buyer_id, 'to_user', v_o.seller_id, 'amount', v_o.total, 'fee', 0,
    'delivery', v_o.delivery, 'channel', coalesce(p_txn->>'channel', v_o.channel), 'city', v_o.city,
    'method', 'hatpay', 'order_id', v_o.id, 'device', p_txn->>'device', 'created_at', v_at);
  v_attempt := jsonb_build_object('actor', v_wallet, 'action', 'checkout_attempt',
    'detail', format('Tk %s from %s to %s for order %s', v_o.total, v_account, v_payee, v_o.id));

  if v_o.store = 'shop' then
    v_entries := jsonb_build_array(
      jsonb_build_object('account', v_account, 'debit', v_o.total, 'credit', 0),
      jsonb_build_object('account', 'SHOP-REV', 'debit', 0, 'credit', v_o.subtotal),
      jsonb_build_object('account', 'SHOP-DLV', 'debit', 0, 'credit', v_o.delivery));
  else
    v_entries := jsonb_build_array(
      jsonb_build_object('account', v_account, 'debit', v_o.total, 'credit', 0),
      jsonb_build_object('account', 'ESCROW', 'debit', 0, 'credit', v_o.total));
  end if;
  v_entries := public.nonzero_entries(v_entries);

  -- checkout_velocity (hold): max_attempts or more earlier payment attempts by this buyer in the
  -- window (Test MFS payments and HatPay checkouts). The entries are stored; nothing moves until
  -- the ops desk releases it (then the order is paid) or rejects it (then it is cancelled).
  if p_rules is not null then
    v_count := public.shop_payment_attempts(
                 p_buyer, v_at - make_interval(mins => (p_rules->>'velocity_window_minutes')::integer), v_at);
    if v_count >= (p_rules->>'velocity_max_attempts')::integer then
      v_reason := 'Held for review by the ops desk. Your balance has not changed.';
      perform public.record_transaction(
        v_base || jsonb_build_object('status', 'held', 'rule_name', 'checkout_velocity', 'reason', v_reason),
        v_entries,
        jsonb_build_array(v_attempt,
          jsonb_build_object('actor', v_wallet, 'action', 'hold_placed', 'rule', 'checkout_velocity',
            'detail', format('%s payment attempts in %s minutes (limit %s)', v_count + 1,
                             p_rules->>'velocity_window_minutes', p_rules->>'velocity_max_attempts'))));
      update public.orders set status = 'held', updated_at = v_at where id = v_o.id;
      insert into public.order_events (order_id, at, status, actor, note)
      values (v_o.id, v_at, 'held', 'system', 'held for review: checkout_velocity');
      return jsonb_build_object('status', 'held', 'txn_id', p_txn->>'id', 'rule', 'checkout_velocity', 'reason', v_reason, 'order_status', 'held');
    end if;
  end if;

  -- Post. If the wallet would go below zero, record a refusal instead (nothing moved).
  begin
    perform public.record_transaction(
      v_base || jsonb_build_object('status', 'success'),
      v_entries,
      jsonb_build_array(v_attempt,
        jsonb_build_object('actor', v_wallet, 'action', 'checkout_posted',
          'detail', format('Tk %s from %s', v_o.total, v_account)),
        jsonb_build_object('actor', 'system', 'action', 'order_paid',
          'detail', case when v_o.store = 'market' then format('Tk %s held in escrow until delivery', v_o.total)
                         else format('Tk %s goods + Tk %s delivery', v_o.subtotal, v_o.delivery) end)));
  exception when raise_exception then
    if sqlerrm not like 'insufficient:%' then
      raise;
    end if;
    v_reason := 'Not enough balance in your HatPay wallet. Nothing was taken; add money and pay again, or cancel the order.';
    perform public.record_transaction(
      v_base || jsonb_build_object('status', 'failed', 'reason', v_reason),
      null,
      jsonb_build_array(v_attempt,
        jsonb_build_object('actor', v_wallet, 'action', 'checkout_refused',
          'detail', format('not enough balance in %s for Tk %s', v_account, v_o.total))));
    return jsonb_build_object('status', 'failed', 'txn_id', p_txn->>'id', 'rule', null, 'reason', v_reason, 'order_status', v_o.status);
  end;

  update public.orders set status = 'paid', txn_id = p_txn->>'id', updated_at = v_at where id = v_o.id;
  insert into public.order_events (order_id, at, status, actor, note)
  values (v_o.id, v_at, 'paid', 'system', format('paid from the HatPay wallet %s', v_account));
  return jsonb_build_object('status', 'success', 'txn_id', p_txn->>'id', 'rule', null, 'reason', null, 'order_status', 'paid');
end
$$;

------------------------------------------------------------------------------
-- refund_order: as in g3_order_states.sql; a hatpay order's money goes back to the buyer's
-- wallet (credit W-<buyer>), an MFS or COD order's back through the MFS (credit MFS-CLR).
------------------------------------------------------------------------------
create or replace function public.refund_order(p_order integer, p_admin uuid, p_reason text, p_txn jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_at      timestamptz := coalesce((p_txn->>'created_at')::timestamptz, now());
  v_o       public.orders%rowtype;
  v_actor   text;
  v_seller  text;
  v_buyer   text;
  v_back    text;
  v_fee     integer;
  v_entries jsonb;
begin
  select * into v_o from public.orders o where o.id = p_order for update;
  if v_o.id is null then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if not ((v_o.method in ('mfs', 'hatpay') and v_o.status in ('paid', 'packed', 'out_for_delivery', 'delivered'))
          or (v_o.method = 'cod' and v_o.status = 'delivered')) then
    raise exception 'cannot_refund:%:%', v_o.status, v_o.method using errcode = 'P0001';
  end if;

  select u.wallet_id into v_actor from public.users u where u.id = p_admin;
  select u.wallet_id into v_seller from public.users u where u.id = v_o.seller_id;
  select u.wallet_id into v_buyer from public.users u where u.id = v_o.buyer_id;
  -- Where the money goes back to.
  v_back := case when v_o.method = 'hatpay' then 'W-' || v_buyer else 'MFS-CLR' end;

  if v_o.store = 'shop' then
    v_fee := v_o.cod_fee;
    v_entries := jsonb_build_array(
      jsonb_build_object('account', 'SHOP-REV', 'debit', v_o.subtotal, 'credit', 0),
      jsonb_build_object('account', 'SHOP-DLV', 'debit', v_o.delivery, 'credit', 0),
      jsonb_build_object('account', 'SYS-FEE', 'debit', v_o.cod_fee, 'credit', 0),
      jsonb_build_object('account', v_back, 'debit', 0, 'credit', v_o.total));
  elsif v_o.status <> 'delivered' then
    v_fee := 0;
    v_entries := jsonb_build_array(
      jsonb_build_object('account', 'ESCROW', 'debit', v_o.total, 'credit', 0),
      jsonb_build_object('account', v_back, 'debit', 0, 'credit', v_o.total));
  else
    v_fee := v_o.commission + v_o.cod_fee;
    v_entries := jsonb_build_array(
      jsonb_build_object('account', 'S-' || v_seller, 'debit', v_o.subtotal - v_o.commission, 'credit', 0),
      jsonb_build_object('account', 'SYS-FEE', 'debit', v_o.commission + v_o.cod_fee, 'credit', 0),
      jsonb_build_object('account', 'MKT-DLV', 'debit', v_o.delivery, 'credit', 0),
      jsonb_build_object('account', v_back, 'debit', 0, 'credit', v_o.total));
  end if;

  perform public.record_transaction(
    jsonb_build_object(
      'id', p_txn->>'id', 'product_line', v_o.store, 'txn_type', 'refund',
      'from_user', v_o.seller_id, 'to_user', v_o.buyer_id, 'amount', v_o.total, 'fee', -v_fee,
      'delivery', v_o.delivery, 'channel', v_o.channel, 'city', v_o.city, 'method', v_o.method,
      'status', 'success', 'reason', nullif(trim(p_reason), ''), 'order_id', v_o.id, 'created_at', v_at),
    public.nonzero_entries(v_entries),
    jsonb_build_array(jsonb_build_object('actor', v_actor, 'action', 'order_refunded',
      'detail', format('Tk %s back to the buyer %s (%s, was %s)%s', v_o.total,
                       case when v_o.method = 'hatpay' then 'in their HatPay wallet ' || v_back else 'through the MFS' end,
                       case when v_o.store = 'shop' then 'Store' when v_o.status = 'delivered' then 'Bazar, from the seller' else 'Bazar, from escrow' end,
                       v_o.status, case when nullif(trim(p_reason), '') is not null then ': ' || trim(p_reason) else '' end))));

  perform public.order_return_stock(v_o.id);
  update public.orders set status = 'refunded', updated_at = v_at where id = v_o.id;
  insert into public.order_events (order_id, at, status, actor, note)
  values (v_o.id, v_at, 'refunded', v_actor, coalesce(nullif(trim(p_reason), ''), 'refunded by the ops desk'));
  return jsonb_build_object('order_id', v_o.id, 'status', 'refunded', 'txn_id', p_txn->>'id', 'amount', v_o.total);
end
$$;

------------------------------------------------------------------------------
-- release_hold: as in g3_shop_rules.sql; a released hatpay checkout marks the order paid.
------------------------------------------------------------------------------
create or replace function public.release_hold(p_txn_id text, p_actor text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.transactions%rowtype;
  v_o public.orders%rowtype;
  v_paid boolean;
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

  -- Shop holds: the held order goes ahead (MFS or HatPay → paid, COD → placed).
  if v.order_id is not null then
    select * into v_o from public.orders o where o.id = v.order_id for update;
    if v_o.status = 'held' then
      v_paid := v_o.method in ('mfs', 'hatpay');
      update public.orders
         set status = case when v_paid then 'paid' else 'placed' end,
             txn_id = case when v_paid then p_txn_id else txn_id end,
             updated_at = now()
       where id = v_o.id;
      insert into public.order_events (order_id, status, actor, note)
      values (v_o.id, case when v_paid then 'paid' else 'placed' end, p_actor,
              format('released by the ops desk (rule %s)', v.rule_name));
    end if;
  end if;
end
$$;

------------------------------------------------------------------------------
-- reconciliation: as in core_reconciliation.sql, with hatpay in checks 3, 4, 5 and 7.
--   3 mfs_clearing     refunds of hatpay orders go to the wallet, not through the MFS
--   4 payments_match   a paid hatpay order has exactly one successful hatpay checkout for its total
--                      that took the total from the buyer's own wallet (there is no payments row)
--   5 escrow           Bazar hatpay orders wait in escrow like MFS ones
--   7 store_revenue    Store hatpay orders count as sold once paid, like MFS ones
------------------------------------------------------------------------------
create or replace function public.reconciliation()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_bal     jsonb;
  v_checks  jsonb := '[]'::jsonb;
  v_d       bigint;
  v_c       bigint;
  v_exp     bigint;
  v_act     bigint;
  v_exp2    bigint;
  v_act2    bigint;
  v_prob    jsonb;
begin
  select coalesce(jsonb_object_agg(code, balance), '{}'::jsonb) into v_bal from public.balances;

  -- 1. trial balance
  select total_debit, total_credit into v_d, v_c from public.ledger_totals();
  v_checks := v_checks || jsonb_build_object('check', 'trial_balance', 'ok', v_d = v_c,
    'what', 'Total debits equal total credits', 'expected', v_d, 'actual', v_c, 'problems', '[]'::jsonb);

  -- 2. fee income
  select coalesce(sum(fee), 0) into v_exp from public.transactions where status = 'success';
  v_act := coalesce((v_bal->>'SYS-FEE')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'fee_income', 'ok', v_exp = v_act,
    'what', 'SYS-FEE balance = sum of fee_tk on successful transactions (refunds count negative)',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 3. MFS clearing (HatPay orders never touch it: paid from and refunded to the wallet)
  select coalesce(sum(case when txn_type = 'refund' and method <> 'hatpay' then amount else 0 end), 0)
       - coalesce(sum(case when txn_type = 'checkout' and method = 'mfs' then amount else 0 end), 0)
    into v_exp from public.transactions where status = 'success';
  v_act := coalesce((v_bal->>'MFS-CLR')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'mfs_clearing', 'ok', v_exp = v_act,
    'what', 'MFS-CLR = refunds paid back through the MFS − MFS checkouts collected (HatPay orders do not touch it)',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 4. payments match orders (MFS and HatPay)
  with paid as (
    select o.id, o.total, o.txn_id, o.method, u.wallet_id as buyer_wallet,
           exists (select 1 from public.order_events e where e.order_id = o.id and e.status = 'paid') as was_paid
      from public.orders o join public.users u on u.id = o.buyer_id
     where o.method in ('mfs', 'hatpay')
  ), ok_checkouts as (
    select t.order_id, t.method, count(*) as n, min(t.id) as txn_id, min(t.amount) as amount, min(t.provider_ref) as payment_id
      from public.transactions t
     where t.txn_type = 'checkout' and t.method in ('mfs', 'hatpay') and t.status = 'success'
     group by t.order_id, t.method
  ), issues as (
    select p.id as order_id,
           case
             when p.was_paid and coalesce(c.n, 0) <> 1 then format('%s successful checkouts (expected 1)', coalesce(c.n, 0))
             when not p.was_paid and coalesce(c.n, 0) > 0 then 'never paid, but has a successful checkout'
             when p.was_paid and c.amount <> p.total then format('checkout Tk %s, order total Tk %s', c.amount, p.total)
             when p.was_paid and p.txn_id is distinct from c.txn_id then 'the order does not point at its checkout'
             when p.was_paid and p.method = 'mfs' and not exists (
               select 1 from public.payments y
                where y.id = c.payment_id and y.order_id = p.id and y.status = 'authorized'
                  and y.approved_amount = p.total and y.captured_at is not null)
               then 'no captured payment approved for exactly the total'
             when p.was_paid and p.method = 'hatpay' and not exists (
               select 1 from public.ledger_entries l
                where l.txn_id = c.txn_id and l.account = 'W-' || p.buyer_wallet and l.debit = p.total)
               then 'the checkout did not take the total from the buyer''s HatPay wallet'
           end as problem
      from paid p left join ok_checkouts c on c.order_id = p.id and c.method = p.method
  )
  select coalesce(jsonb_agg(jsonb_build_object('order_id', order_id, 'problem', problem) order by order_id) filter (where problem is not null), '[]'::jsonb),
         count(*) filter (where problem is null), count(*)
    into v_prob, v_exp, v_act from issues;
  v_checks := v_checks || jsonb_build_object('check', 'payments_match', 'ok', jsonb_array_length(v_prob) = 0,
    'what', 'Every paid MFS or HatPay order has exactly one successful checkout for its total, pointing at a payment approved for exactly that total and captured once (MFS) or a debit of exactly that total on the buyer''s wallet (HatPay); unpaid orders have none',
    'expected', v_act, 'actual', v_exp, 'problems', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(v_prob) x limit 20) s));

  -- 5. escrow
  select coalesce(sum(total), 0) into v_exp from public.orders
   where store = 'market' and method in ('mfs', 'hatpay') and status in ('paid', 'packed', 'out_for_delivery');
  v_act := coalesce((v_bal->>'ESCROW')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'escrow', 'ok', v_exp = v_act,
    'what', 'ESCROW = totals of Bazar MFS and HatPay orders paid, packed or out for delivery (not yet confirmed)',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 6. seller payable
  with s as (
    select u.wallet_id,
           coalesce((select sum(o.subtotal - o.commission) from public.orders o where o.seller_id = u.id and o.status = 'delivered'), 0) as expected,
           coalesce((v_bal->>('S-' || u.wallet_id))::bigint, 0) as actual
      from public.users u where u.role = 'seller'
  )
  select coalesce(jsonb_agg(jsonb_build_object('seller', 'S-' || wallet_id, 'expected', expected, 'actual', actual)) filter (where expected <> actual), '[]'::jsonb),
         coalesce(sum(expected), 0), coalesce(sum(actual), 0)
    into v_prob, v_exp, v_act from s;
  v_checks := v_checks || jsonb_build_object('check', 'seller_payable', 'ok', jsonb_array_length(v_prob) = 0,
    'what', 'Each seller''s S- balance = goods − commission of their delivered orders (refunds taken back)',
    'expected', v_exp, 'actual', v_act, 'problems', v_prob);

  -- 7. Store revenue and delivery income
  select coalesce(sum(subtotal), 0), coalesce(sum(delivery), 0) into v_exp, v_exp2 from public.orders
   where store = 'shop'
     and ((method in ('mfs', 'hatpay') and status in ('paid', 'packed', 'out_for_delivery', 'delivered'))
          or (method = 'cod' and status = 'delivered'));
  v_act := coalesce((v_bal->>'SHOP-REV')::bigint, 0);
  v_act2 := coalesce((v_bal->>'SHOP-DLV')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'store_revenue', 'ok', v_exp = v_act and v_exp2 = v_act2,
    'what', 'SHOP-REV and SHOP-DLV = goods and delivery of Store orders sold (MFS or HatPay paid or later, COD delivered; refunds taken back)',
    'expected', jsonb_build_object('SHOP-REV', v_exp, 'SHOP-DLV', v_exp2),
    'actual', jsonb_build_object('SHOP-REV', v_act, 'SHOP-DLV', v_act2), 'problems', '[]'::jsonb);

  -- 8. Bazar delivery income
  select coalesce(sum(delivery), 0) into v_exp from public.orders where store = 'market' and status = 'delivered';
  v_act := coalesce((v_bal->>'MKT-DLV')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'bazar_delivery', 'ok', v_exp = v_act,
    'what', 'MKT-DLV = delivery charged on delivered Bazar orders',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 9. COD clearing
  select -coalesce(sum(o.total), 0) into v_exp from public.orders o
   where o.method = 'cod' and exists (select 1 from public.order_events e where e.order_id = o.id and e.status = 'delivered');
  v_act := coalesce((v_bal->>'COD-CLR')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'cod_clearing', 'ok', v_exp = v_act,
    'what', 'COD-CLR = − totals of cash-on-delivery orders the courier collected (a refund goes back through the MFS, not the courier)',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 10. merchant takings
  with m as (
    select u.wallet_id,
           coalesce((select sum(t.amount) from public.transactions t where t.to_user = u.id and t.txn_type = 'merchant_pay' and t.status = 'success'), 0)
         - coalesce((select sum(t.amount) from public.transactions t where t.from_user = u.id and t.txn_type = 'settlement' and t.status = 'success'), 0) as expected,
           coalesce((v_bal->>('MU-' || u.wallet_id))::bigint, 0) as actual
      from public.users u where u.role = 'merchant'
  )
  select coalesce(jsonb_agg(jsonb_build_object('shop', 'MU-' || wallet_id, 'expected', expected, 'actual', actual)) filter (where expected <> actual), '[]'::jsonb),
         coalesce(sum(expected), 0), coalesce(sum(actual), 0)
    into v_prob, v_exp, v_act from m;
  v_checks := v_checks || jsonb_build_object('check', 'merchant_takings', 'ok', jsonb_array_length(v_prob) = 0,
    'what', 'Each shop''s MU- (unsettled takings) = its successful shop payments − its settlements',
    'expected', v_exp, 'actual', v_act, 'problems', v_prob);

  return jsonb_build_object(
    'checked_at', now(),
    'all_ok', not exists (select 1 from jsonb_array_elements(v_checks) c where not (c->>'ok')::boolean),
    'checks', v_checks);
end
$$;

revoke all on function public.shop_payment_attempts(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.pay_order_hatpay(integer, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.shop_payment_attempts(uuid, timestamptz, timestamptz) to service_role;
grant execute on function public.pay_order_hatpay(integer, uuid, jsonb, jsonb) to service_role;
