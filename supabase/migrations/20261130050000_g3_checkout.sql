-- Groups 3 + 4, part 2: checkout, orders and the mock payment service ("Hatbazar Pay").
--
--   orders, order_items, order_events : the order, a copy of what was bought at what price,
--                                       and every status change (who, when).
--   payments                          : owned by the mock payment service, as if it were an
--                                       outside provider (amount asked, amount approved, status).
--   place_order()     : prices the order from the database (never from the client), reserves
--                       stock, creates the order and its items, empties that bag. One step,
--                       under the shopper's bag lock.
--   capture_payment() : the ONLY place an MFS order becomes paid. Checks the payment belongs to
--                       this buyer and this order, then records a `checkout` transaction:
--                       declined → failed; approved amount ≠ order total → failed, rule
--                       amount_mismatch; otherwise success, the ledger posts and the order is paid.
-- Postings (docs/group-3-4-store-bazar/DATA_MODEL.md):
--   Store:  debit MFS-CLR total · credit SHOP-REV subtotal · credit SHOP-DLV delivery
--   Bazar:  debit MFS-CLR total · credit ESCROW total (the seller is paid on delivery, part 4)
-- Cash-on-delivery orders are `placed` with no transaction yet; the money posts when the
-- courier collects (part 3).

create sequence public.order_no start 50001;

create table public.orders (
  id          integer primary key default nextval('public.order_no'),
  store       text not null check (store in ('shop', 'market')),
  buyer_id    uuid not null references public.users(id),
  seller_id   uuid references public.users(id),
  subtotal    integer not null check (subtotal > 0),
  delivery    integer not null check (delivery >= 0),
  cod_fee     integer not null default 0 check (cod_fee >= 0),
  commission  integer not null default 0 check (commission >= 0),   -- Bazar: taken from the seller at release
  total       integer not null,
  method      text not null check (method in ('mfs', 'cod')),
  status      text not null check (status in ('pending_payment', 'paid', 'placed', 'held', 'packed',
                                              'out_for_delivery', 'delivered', 'refunded', 'cancelled')),
  city        text not null,
  address     text not null,
  channel     text not null check (channel in ('app', 'web')),
  txn_id      text references public.transactions(id),             -- the successful checkout
  created_at  timestamptz not null default now(),
  updated_at  timestamptz,
  check (total = subtotal + delivery + cod_fee),
  check ((store = 'shop') = (seller_id is null)),
  check (method = 'cod' or cod_fee = 0)
);
alter sequence public.order_no owned by public.orders.id;
create index orders_buyer_idx on public.orders (buyer_id, created_at);
create index orders_seller_idx on public.orders (seller_id, created_at) where seller_id is not null;
create index orders_status_idx on public.orders (status);

create table public.order_items (
  order_id    integer not null references public.orders(id) on delete cascade,
  product_id  integer not null references public.products(id),
  name        text not null,
  price       integer not null check (price > 0),
  qty         integer not null check (qty > 0),
  primary key (order_id, product_id)
);

create table public.order_events (
  id        bigint generated always as identity primary key,
  order_id  integer not null references public.orders(id) on delete cascade,
  at        timestamptz not null default now(),
  status    text not null,
  actor     text not null,
  note      text
);
create index order_events_order_idx on public.order_events (order_id, id);

create table public.payments (
  id               text primary key check (id ~ '^PAY[A-HJ-NP-Z2-9]{5}$'),
  order_id         integer not null references public.orders(id) on delete cascade,
  payer_id         uuid not null references public.users(id),
  amount           integer not null check (amount > 0),
  merchant         text not null check (merchant in ('SHOP', 'ESCROW')),
  status           text not null default 'created' check (status in ('created', 'authorized', 'declined')),
  approved_amount  integer,
  mode             text check (mode in ('normal', 'short', 'decline')),
  reason           text,
  created_at       timestamptz not null default now(),
  decided_at       timestamptz,
  captured_at      timestamptz                          -- set once the shop server has used it
);
create index payments_order_idx on public.payments (order_id);

-- A transaction's order_id now points at a real order.
alter table public.transactions
  add constraint transactions_order_fk foreign key (order_id) references public.orders(id);

------------------------------------------------------------------------------
-- place_order
-- p_fees: {"delivery": {"Dhaka": 60, "other": 120}, "cod_fee": 20, "commission_pct": 5}
-- Returns the order as jsonb. Errors: 'bag_empty', 'not_on_sale:<name>', 'stock:<name>:<left>',
-- 'two_sellers'.
------------------------------------------------------------------------------
create function public.place_order(
  p_buyer uuid, p_store text, p_method text, p_city text, p_address text, p_channel text,
  p_fees jsonb, p_at timestamptz default null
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

  insert into public.orders (store, buyer_id, seller_id, subtotal, delivery, cod_fee, commission, total,
                             method, status, city, address, channel, created_at)
  values (p_store, p_buyer, v_seller, v_subtotal, v_delivery, v_cod, v_comm, v_subtotal + v_delivery + v_cod,
          p_method, case when p_method = 'mfs' then 'pending_payment' else 'placed' end,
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
          case when p_method = 'mfs' then 'waiting for payment' else 'cash on delivery' end);
  insert into public.audit_log (at, actor, action, order_id, detail)
  values (v_at, v_wallet, 'order_placed', v_order.id,
          format('%s order, %s, Tk %s goods + Tk %s delivery%s = Tk %s, %s',
                 case when p_store = 'shop' then 'Store' else 'Bazar' end, upper(p_method),
                 v_subtotal, v_delivery,
                 case when v_cod > 0 then format(' + Tk %s COD', v_cod) else '' end,
                 v_order.total, p_city));

  return to_jsonb(v_order);
end
$$;

------------------------------------------------------------------------------
-- capture_payment
-- p_txn: {"id", "channel", "created_at" (seed only)}
-- Returns {"status": "success"|"failed", "txn_id", "rule", "reason", "order_status"}.
-- Errors: 'order_not_found', 'order_state:<status>', 'payment_not_found', 'payment_used',
-- 'payment_not_decided'.
------------------------------------------------------------------------------
create function public.capture_payment(p_order integer, p_buyer uuid, p_payment text, p_txn jsonb)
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

  perform public.record_transaction(
    v_base || jsonb_build_object('status', 'success'),
    (select jsonb_agg(e) from jsonb_array_elements(v_entries) e where (e->>'debit')::int + (e->>'credit')::int > 0),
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

alter table public.orders       enable row level security;
alter table public.order_items  enable row level security;
alter table public.order_events enable row level security;
alter table public.payments     enable row level security;
revoke all on public.orders, public.order_items, public.order_events, public.payments from anon, authenticated;
grant select, insert, update, delete, truncate on public.orders, public.order_items, public.order_events, public.payments to service_role;
grant usage, select on sequence public.order_no to service_role;
revoke all on function public.place_order(uuid, text, text, text, text, text, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.capture_payment(integer, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(uuid, text, text, text, text, text, jsonb, timestamptz) to service_role;
grant execute on function public.capture_payment(integer, uuid, text, jsonb) to service_role;

-- seed_reset() also empties orders and payments (order numbers start again at 50001).
create or replace function public.seed_reset(p_confirm text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_confirm is distinct from 'reset hatbazar test data' then
    raise exception 'refused: pass the confirmation phrase to reset the test data';
  end if;

  truncate table
    public.payments, public.order_events, public.order_items, public.orders,
    public.cart_items, public.products,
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
