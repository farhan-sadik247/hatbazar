-- Groups 3 + 4, part 3: order states, delivery postings, cancel and refund.
--
-- advance_order(): moves an order one step, and posts money where delivery moves it.
--   paid | placed → packed → out_for_delivery → delivered
--   Who: the ops desk any order; a Bazar seller only their own order to packed / out_for_delivery;
--        the buyer only "I received it" (→ delivered) on their own Bazar order. Never the seller.
--   On delivered:
--     Store, MFS  : nothing posts (the checkout already did)
--     Store, COD  : cod_collected   debit COD-CLR total · credit SHOP-REV goods, SHOP-DLV delivery, SYS-FEE COD charge
--     Bazar, MFS  : escrow_release  debit ESCROW total  · credit S-<seller> goods − commission, SYS-FEE commission, MKT-DLV delivery
--     Bazar, COD  : cod_collected   debit COD-CLR total · credit S-<seller> goods − commission, SYS-FEE commission + COD charge, MKT-DLV delivery
-- cancel_order(): only while no money has moved (MFS not paid yet, or COD not delivered). Stock goes back.
-- refund_order(): ops desk, once money has moved. Posts the reverse and the money goes back through
--   the MFS (credit MFS-CLR). Stock goes back. The refund row's fee_tk is minus the fee earned on the order.
--     Store                 : debit SHOP-REV goods, SHOP-DLV delivery, SYS-FEE COD charge · credit MFS-CLR total
--     Bazar before delivery : debit ESCROW total · credit MFS-CLR total
--     Bazar after delivery  : debit S-<seller> goods − commission, SYS-FEE commission + COD charge, MKT-DLV delivery · credit MFS-CLR total

create function public.order_return_stock(p_order integer)
returns void
language sql
set search_path = ''
as $$
  update public.products p set stock = p.stock + i.qty
    from public.order_items i
   where i.order_id = p_order and i.product_id = p.id;
$$;

-- Entries without zero lines (a 0 commission or 0 COD charge is left out).
create function public.nonzero_entries(p_entries jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(p_entries) e
   where (e->>'debit')::integer + (e->>'credit')::integer > 0;
$$;

------------------------------------------------------------------------------
-- advance_order(p_order, p_to, p_user, p_role, p_txn)
-- p_role: 'admin' (ops desk) | 'seller' | 'buyer'.  p_txn: {"id", "created_at" (seed only)}
-- Returns {"order_id", "status", "txn_id"}.  Errors: 'order_not_found', 'bad_move:<from>:<next>',
-- 'not_allowed:<why>', and those of record_transaction().
------------------------------------------------------------------------------
create function public.advance_order(p_order integer, p_to text, p_user uuid, p_role text, p_txn jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_at      timestamptz := coalesce((p_txn->>'created_at')::timestamptz, now());
  v_o       public.orders%rowtype;
  v_next    text;
  v_actor   text;
  v_seller  text;
  v_type    text;
  v_fee     integer;
  v_entries jsonb;
  v_txn     text;
  v_detail  text;
begin
  select * into v_o from public.orders o where o.id = p_order for update;
  -- Sellers and buyers only see their own orders (same answer as "does not exist").
  if v_o.id is null
     or (p_role = 'seller' and v_o.seller_id is distinct from p_user)
     or (p_role = 'buyer' and v_o.buyer_id <> p_user) then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  v_next := case v_o.status
              when 'paid' then 'packed' when 'placed' then 'packed'
              when 'packed' then 'out_for_delivery' when 'out_for_delivery' then 'delivered' end;
  if v_next is null or p_to is distinct from v_next then
    raise exception 'bad_move:%:%', v_o.status, coalesce(v_next, 'none') using errcode = 'P0001';
  end if;
  if p_role = 'seller' and p_to = 'delivered' then
    raise exception 'not_allowed:seller_delivered' using errcode = 'P0001';
  end if;
  if p_role = 'buyer' and (p_to <> 'delivered' or v_o.store <> 'market') then
    raise exception 'not_allowed:buyer' using errcode = 'P0001';
  end if;
  if p_role not in ('admin', 'seller', 'buyer') then
    raise exception 'not_allowed:role' using errcode = 'P0001';
  end if;

  select u.wallet_id into v_actor from public.users u where u.id = p_user;

  if p_to = 'delivered' then
    select u.wallet_id into v_seller from public.users u where u.id = v_o.seller_id;
    if v_o.store = 'shop' and v_o.method = 'cod' then
      v_type := 'cod_collected';
      v_fee := v_o.cod_fee;
      v_entries := jsonb_build_array(
        jsonb_build_object('account', 'COD-CLR', 'debit', v_o.total, 'credit', 0),
        jsonb_build_object('account', 'SHOP-REV', 'debit', 0, 'credit', v_o.subtotal),
        jsonb_build_object('account', 'SHOP-DLV', 'debit', 0, 'credit', v_o.delivery),
        jsonb_build_object('account', 'SYS-FEE', 'debit', 0, 'credit', v_o.cod_fee));
      v_detail := format('courier collected Tk %s cash', v_o.total);
    elsif v_o.store = 'market' then
      v_type := case when v_o.method = 'cod' then 'cod_collected' else 'escrow_release' end;
      v_fee := v_o.commission + v_o.cod_fee;
      v_entries := jsonb_build_array(
        jsonb_build_object('account', case when v_o.method = 'cod' then 'COD-CLR' else 'ESCROW' end, 'debit', v_o.total, 'credit', 0),
        jsonb_build_object('account', 'S-' || v_seller, 'debit', 0, 'credit', v_o.subtotal - v_o.commission),
        jsonb_build_object('account', 'SYS-FEE', 'debit', 0, 'credit', v_o.commission + v_o.cod_fee),
        jsonb_build_object('account', 'MKT-DLV', 'debit', 0, 'credit', v_o.delivery));
      v_detail := format('Tk %s to the seller S-%s (goods Tk %s − commission Tk %s), delivery Tk %s%s',
        v_o.subtotal - v_o.commission, v_seller, v_o.subtotal, v_o.commission, v_o.delivery,
        case when v_o.method = 'cod' then format(', courier collected Tk %s cash', v_o.total) else ', released from escrow' end);
    end if;

    if v_type is not null then
      v_txn := p_txn->>'id';
      perform public.record_transaction(
        jsonb_build_object(
          'id', v_txn, 'product_line', v_o.store, 'txn_type', v_type,
          'from_user', v_o.buyer_id, 'to_user', v_o.seller_id, 'amount', v_o.total, 'fee', v_fee,
          'delivery', v_o.delivery, 'channel', v_o.channel, 'city', v_o.city, 'method', v_o.method,
          'status', 'success', 'order_id', v_o.id, 'created_at', v_at),
        public.nonzero_entries(v_entries),
        jsonb_build_array(jsonb_build_object('actor', v_actor, 'action', v_type, 'detail', v_detail)));
    end if;
  end if;

  update public.orders set status = p_to, updated_at = v_at where id = v_o.id;
  insert into public.order_events (order_id, at, status, actor, note)
  values (v_o.id, v_at, p_to, v_actor,
          case when p_role = 'buyer' then 'buyer confirmed: received' when p_role = 'seller' then 'by the seller' else 'by the ops desk' end);
  insert into public.audit_log (at, actor, action, txn_id, order_id, detail)
  values (v_at, v_actor, 'order_' || p_to, v_txn, v_o.id, format('%s → %s', v_o.status, p_to));
  return jsonb_build_object('order_id', v_o.id, 'status', p_to, 'txn_id', v_txn);
end
$$;

------------------------------------------------------------------------------
-- cancel_order(p_order, p_user, p_role, p_reason, p_at)
-- p_role: 'admin' | 'buyer'. Only while no money has moved; stock goes back.
-- Errors: 'order_not_found', 'cannot_cancel:<status>:<method>'.
------------------------------------------------------------------------------
create function public.cancel_order(p_order integer, p_user uuid, p_role text, p_reason text, p_at timestamptz default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_at    timestamptz := coalesce(p_at, now());
  v_o     public.orders%rowtype;
  v_actor text;
  v_ok    boolean;
begin
  select * into v_o from public.orders o where o.id = p_order for update;
  if v_o.id is null or (p_role = 'buyer' and v_o.buyer_id <> p_user) then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  v_ok := case
    when p_role = 'buyer' then v_o.status in ('pending_payment', 'placed')
    when p_role = 'admin' then v_o.status = 'pending_payment'
                            or (v_o.method = 'cod' and v_o.status in ('placed', 'packed', 'out_for_delivery'))
    else false end;
  if not v_ok then
    raise exception 'cannot_cancel:%:%', v_o.status, v_o.method using errcode = 'P0001';
  end if;

  select u.wallet_id into v_actor from public.users u where u.id = p_user;
  perform public.order_return_stock(v_o.id);
  update public.orders set status = 'cancelled', updated_at = v_at where id = v_o.id;
  insert into public.order_events (order_id, at, status, actor, note)
  values (v_o.id, v_at, 'cancelled', v_actor, coalesce(nullif(trim(p_reason), ''), case when p_role = 'buyer' then 'cancelled by the buyer' else 'cancelled by the ops desk' end));
  insert into public.audit_log (at, actor, action, order_id, detail)
  values (v_at, v_actor, 'order_cancelled', v_o.id,
          format('%s → cancelled, stock returned%s', v_o.status, case when nullif(trim(p_reason), '') is not null then ': ' || trim(p_reason) else '' end));
  return jsonb_build_object('order_id', v_o.id, 'status', 'cancelled');
end
$$;

------------------------------------------------------------------------------
-- refund_order(p_order, p_admin, p_reason, p_txn)  — ops desk only (the API checks the role).
-- Errors: 'order_not_found', 'cannot_refund:<status>:<method>', and those of record_transaction().
------------------------------------------------------------------------------
create function public.refund_order(p_order integer, p_admin uuid, p_reason text, p_txn jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_at      timestamptz := coalesce((p_txn->>'created_at')::timestamptz, now());
  v_o       public.orders%rowtype;
  v_actor   text;
  v_seller  text;
  v_fee     integer;
  v_entries jsonb;
begin
  select * into v_o from public.orders o where o.id = p_order for update;
  if v_o.id is null then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if not ((v_o.method = 'mfs' and v_o.status in ('paid', 'packed', 'out_for_delivery', 'delivered'))
          or (v_o.method = 'cod' and v_o.status = 'delivered')) then
    raise exception 'cannot_refund:%:%', v_o.status, v_o.method using errcode = 'P0001';
  end if;

  select u.wallet_id into v_actor from public.users u where u.id = p_admin;
  select u.wallet_id into v_seller from public.users u where u.id = v_o.seller_id;

  if v_o.store = 'shop' then
    v_fee := v_o.cod_fee;
    v_entries := jsonb_build_array(
      jsonb_build_object('account', 'SHOP-REV', 'debit', v_o.subtotal, 'credit', 0),
      jsonb_build_object('account', 'SHOP-DLV', 'debit', v_o.delivery, 'credit', 0),
      jsonb_build_object('account', 'SYS-FEE', 'debit', v_o.cod_fee, 'credit', 0),
      jsonb_build_object('account', 'MFS-CLR', 'debit', 0, 'credit', v_o.total));
  elsif v_o.status <> 'delivered' then
    v_fee := 0;
    v_entries := jsonb_build_array(
      jsonb_build_object('account', 'ESCROW', 'debit', v_o.total, 'credit', 0),
      jsonb_build_object('account', 'MFS-CLR', 'debit', 0, 'credit', v_o.total));
  else
    v_fee := v_o.commission + v_o.cod_fee;
    v_entries := jsonb_build_array(
      jsonb_build_object('account', 'S-' || v_seller, 'debit', v_o.subtotal - v_o.commission, 'credit', 0),
      jsonb_build_object('account', 'SYS-FEE', 'debit', v_o.commission + v_o.cod_fee, 'credit', 0),
      jsonb_build_object('account', 'MKT-DLV', 'debit', v_o.delivery, 'credit', 0),
      jsonb_build_object('account', 'MFS-CLR', 'debit', 0, 'credit', v_o.total));
  end if;

  perform public.record_transaction(
    jsonb_build_object(
      'id', p_txn->>'id', 'product_line', v_o.store, 'txn_type', 'refund',
      'from_user', v_o.seller_id, 'to_user', v_o.buyer_id, 'amount', v_o.total, 'fee', -v_fee,
      'delivery', v_o.delivery, 'channel', v_o.channel, 'city', v_o.city, 'method', v_o.method,
      'status', 'success', 'reason', nullif(trim(p_reason), ''), 'order_id', v_o.id, 'created_at', v_at),
    public.nonzero_entries(v_entries),
    jsonb_build_array(jsonb_build_object('actor', v_actor, 'action', 'order_refunded',
      'detail', format('Tk %s back to the buyer through the MFS (%s, was %s)%s', v_o.total,
                       case when v_o.store = 'shop' then 'Store' when v_o.status = 'delivered' then 'Bazar, from the seller' else 'Bazar, from escrow' end,
                       v_o.status, case when nullif(trim(p_reason), '') is not null then ': ' || trim(p_reason) else '' end))));

  perform public.order_return_stock(v_o.id);
  update public.orders set status = 'refunded', updated_at = v_at where id = v_o.id;
  insert into public.order_events (order_id, at, status, actor, note)
  values (v_o.id, v_at, 'refunded', v_actor, coalesce(nullif(trim(p_reason), ''), 'refunded by the ops desk'));
  return jsonb_build_object('order_id', v_o.id, 'status', 'refunded', 'txn_id', p_txn->>'id', 'amount', v_o.total);
end
$$;

revoke all on function public.order_return_stock(integer) from public, anon, authenticated;
revoke all on function public.nonzero_entries(jsonb) from public, anon, authenticated;
revoke all on function public.advance_order(integer, text, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.cancel_order(integer, uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.refund_order(integer, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.order_return_stock(integer) to service_role;
grant execute on function public.nonzero_entries(jsonb) to service_role;
grant execute on function public.advance_order(integer, text, uuid, text, jsonb) to service_role;
grant execute on function public.cancel_order(integer, uuid, text, text, timestamptz) to service_role;
grant execute on function public.refund_order(integer, uuid, text, jsonb) to service_role;
