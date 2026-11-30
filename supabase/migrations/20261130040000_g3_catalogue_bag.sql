-- Groups 3 + 4, part 1: the catalogue and the bag.
--
--   products   : Hatbazar Store items (store = 'shop', sold by Hatbazar, no seller) and
--                Bazar listings (store = 'market', each with its seller).
--   cart_items : each shopper's bag lines. A shopper has two bags, one per store; the store
--                comes from the product. A Bazar bag holds ONE seller's items only.
--   bag_set()  : adds to or sets a bag line in one step under a per-shopper lock, checking
--                stock, the 20-per-line cap and the one-seller rule, so two quick requests
--                cannot get round them.
-- Prices, delivery and the order total are worked out at checkout (part 2), from the database.

create table public.products (
  id          integer generated always as identity primary key,
  store       text not null check (store in ('shop', 'market')),
  seller_id   uuid references public.users(id),
  name        text not null check (length(trim(name)) >= 3),
  bn          text not null,                         -- the Bangla word on the stall-sign tile
  blurb       text not null default '',
  category    text not null,
  price       integer not null check (price > 0 and price <= 1000000),
  unit        text not null,                         -- "400 g", "1 l", "5 kg", "each"
  stock       integer not null check (stock >= 0),
  active      boolean not null default true,         -- false = taken down (kept for old orders)
  created_at  timestamptz not null default now(),
  check ((store = 'shop') = (seller_id is null))     -- Store items have no seller, Bazar items have one
);
create index products_store_idx on public.products (store, category) where active;
create index products_seller_idx on public.products (seller_id);

create table public.cart_items (
  user_id     uuid not null references public.users(id) on delete cascade,
  product_id  integer not null references public.products(id) on delete cascade,
  qty         integer not null check (qty between 1 and 20),
  added_at    timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- p_mode 'add' adds p_qty to the line (a new line if none); 'set' sets it. A result of 0 or
-- less removes the line. Returns {"product_id", "store", "qty"} (qty 0 = removed).
-- Errors: 'not_found', 'out_of_stock:<stock>', 'qty_limit', 'other_seller:<seller name>'.
create function public.bag_set(p_user uuid, p_product integer, p_qty integer, p_mode text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_p      public.products%rowtype;
  v_have   integer;
  v_new    integer;
  v_other  text;
begin
  perform pg_advisory_xact_lock(hashtext('bag:' || p_user::text));

  select * into v_p from public.products p where p.id = p_product;
  select c.qty into v_have from public.cart_items c where c.user_id = p_user and c.product_id = p_product;
  v_new := case when p_mode = 'add' then coalesce(v_have, 0) + p_qty else p_qty end;

  if v_new <= 0 then
    delete from public.cart_items c where c.user_id = p_user and c.product_id = p_product;
    return jsonb_build_object('product_id', p_product, 'store', v_p.store, 'qty', 0);
  end if;

  if v_p.id is null or not v_p.active then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_new > 20 then
    raise exception 'qty_limit' using errcode = 'P0001';
  end if;
  if v_new > v_p.stock then
    raise exception 'out_of_stock:%', v_p.stock using errcode = 'P0001';
  end if;

  if v_p.store = 'market' then
    select u.name into v_other
      from public.cart_items c
      join public.products p on p.id = c.product_id
      join public.users u on u.id = p.seller_id
     where c.user_id = p_user and p.store = 'market' and p.seller_id <> v_p.seller_id
     limit 1;
    if v_other is not null then
      raise exception 'other_seller:%', v_other using errcode = 'P0001';
    end if;
  end if;

  insert into public.cart_items (user_id, product_id, qty) values (p_user, p_product, v_new)
  on conflict (user_id, product_id) do update set qty = excluded.qty;
  return jsonb_build_object('product_id', p_product, 'store', v_p.store, 'qty', v_new);
end
$$;

alter table public.products   enable row level security;
alter table public.cart_items enable row level security;
revoke all on public.products, public.cart_items from anon, authenticated;
grant select, insert, update, delete, truncate on public.products, public.cart_items to service_role;
revoke all on function public.bag_set(uuid, integer, integer, text) from public, anon, authenticated;
grant execute on function public.bag_set(uuid, integer, integer, text) to service_role;

-- seed_reset() also empties the catalogue and the bags (and restarts product ids at 1).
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
