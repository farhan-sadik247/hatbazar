# Data model: Store (G3) and Bazar (G4)

Owner: back end (G3) with the seller-side developer (G4). Core tables (`users`, `accounts`, `transactions`, `ledger_entries`, `audit_log`, `kyc.kyc_checks`) and `post_transaction()` are in `../STACK.md`. Order states are in `ORDER_STATES.md`.

## Roles

| Role | Can |
|---|---|
| `customer` (shopper) | Browse, bag, checkout, pay, see own orders, confirm Bazar delivery |
| `seller` (Bazar) | List products, see held funds, mark own orders packed / out for delivery |
| `admin` (ops desk) | Move Store orders, confirm deliveries, refund, review holds, export |

## Commerce tables

```sql
-- Delivery fees are not a table: backend/lib/shop/fees.ts (Dhaka Tk 60, elsewhere Tk 120, COD charge Tk 20).
-- Full definitions: backend/supabase/migrations/*_g3_*.sql and *_g4_*.sql.

create table products (
  id serial primary key,
  store text not null check (store in ('shop','market')),
  seller_id uuid references users(id),            -- null for the Store
  name text not null, bn text not null,           -- bn: Bangla word for the stall-sign tile
  blurb text not null, category text not null,
  price integer not null check (price > 0 and price <= 1000000), unit text not null,
  stock integer not null check (stock >= 0),
  active boolean not null default true,           -- false = taken down by the seller (kept for old orders)
  created_at timestamptz not null default now()
);                                                -- the tile colour is worked out on screen from the id

create table cart_items (
  user_id uuid references users(id), product_id int references products(id),
  store text not null, qty integer not null check (qty > 0),
  primary key (user_id, product_id)
);

create sequence order_no start 50001;
create table orders (
  id integer primary key default nextval('order_no'),
  store text not null, buyer_id uuid not null references users(id), seller_id uuid references users(id),
  subtotal integer not null, delivery integer not null, cod_fee integer not null default 0,
  commission integer not null default 0,           -- Bazar only
  total integer not null,                          -- subtotal + delivery + cod_fee
  method text not null check (method in ('mfs','cod','hatpay')),   -- hatpay: from the buyer's HatPay wallet
  status text not null,                            -- see ORDER_STATES.md
  city text not null, address text not null, channel text not null,
  txn_id text references transactions(id),         -- the successful checkout
  created_at timestamptz not null default now()
);

create table order_items (order_id int references orders(id), product_id int, name text, price int, qty int);
create table order_events (id bigserial primary key, order_id int references orders(id), status text, at timestamptz default now(), actor text);

-- owned by the mock payment service
create table payments (
  id text primary key,                              -- PAY7KX2A
  order_id int not null references orders(id), payer_id uuid not null,
  amount integer not null, approved_amount integer,
  status text not null,                             -- created | authorized | declined
  reason text, mode text, created_at timestamptz not null default now()
);
```

## Ledger accounts

| Code | Kind | Meaning | May go negative |
|---|---|---|---|
| `MFS-CLR` | `mfs_clearing` | Money the MFS partner collected for us and owes us | **yes** (asset side) |
| `COD-CLR` | `cod_clearing` | Cash the courier collected and owes us | **yes** (asset side) |
| `SHOP-REV` | `shop_revenue` | Store sales | no |
| `SHOP-DLV` | `delivery_income` | Store delivery income | no |
| `ESCROW` | `escrow` | Bazar buyer funds held until delivery | no |
| `S-<wallet_id>` | `seller_payable` | What Hatbazar owes each Bazar seller | no |
| `MKT-DLV` | `delivery_income` | Bazar delivery income | no |
| `SYS-FEE` | `fee_income` | COD handling + Bazar commission | no |
| `W-<wallet_id>` | `customer_wallet` | The buyer's HatPay wallet (Group 1's account), debited by a HatPay checkout and credited by its refund | no |

## Postings

### Store (Group 3), order 50213: goods Tk 3,100 + delivery Tk 80 = Tk 3,180, paid by MFS

| Account | Debit | Credit |
|---|---|---|
| MFS clearing `MFS-CLR` | 3,180 | |
| Store sales `SHOP-REV` | | 3,100 |
| Store delivery `SHOP-DLV` | | 80 |
| **Total** | **3,180** | **3,180** |

**Store COD order**, posted when the courier collects at delivery (goods 1,330 + delivery 60 + COD 20 = 1,410): debit `COD-CLR` 1,410 · credit `SHOP-REV` 1,330, `SHOP-DLV` 60, `SYS-FEE` 20.

**Store refund (MFS order):** debit `SHOP-REV` 3,100, `SHOP-DLV` 80 · credit `MFS-CLR` 3,180 (money goes back through the MFS). Refund row has `fee_tk` = −(checkout fee).

**Store order paid from the HatPay wallet** (same order, buyer `01711000001`, `method = hatpay`, no MFS):

| Account | Debit | Credit |
|---|---|---|
| Buyer's wallet `W-01711000001` | 3,180 | |
| Store sales `SHOP-REV` | | 3,100 |
| Store delivery `SHOP-DLV` | | 80 |
| **Total** | **3,180** | **3,180** |

**Store refund (HatPay order):** debit `SHOP-REV` 3,100, `SHOP-DLV` 80 · credit `W-01711000001` 3,180 (straight back to the wallet).

### Bazar (Group 4), order 50236: saree Tk 4,800, commission 5% = Tk 240, delivery Tk 60, total Tk 4,860

**Payment validated (escrow in):**

| Account | Debit | Credit |
|---|---|---|
| MFS clearing `MFS-CLR` | 4,860 | |
| Bazar escrow `ESCROW` | | 4,860 |
| Seller payable | stays 0 | |

**Delivered (escrow release):**

| Account | Debit | Credit |
|---|---|---|
| Bazar escrow `ESCROW` | 4,860 | |
| Tangail Taant Ghar `S-01611000001` | | 4,560 |
| Commission `SYS-FEE` | | 240 |
| Bazar delivery `MKT-DLV` | | 60 |
| **Total** | **4,860** | **4,860** |

**Paid from the HatPay wallet instead:** debit `W-<buyer>` 4,860 · credit `ESCROW` 4,860. Release on delivery is the same as above.

**Refund before delivery:** debit `ESCROW` 4,860 · credit `MFS-CLR` 4,860 (HatPay order: credit `W-<buyer>`). Seller receives nothing.
**Refund after delivery:** debit `S-seller` 4,560, `SYS-FEE` 240, `MKT-DLV` 60 · credit `MFS-CLR` 4,860 (HatPay order: credit `W-<buyer>`).
**Bazar COD delivered:** debit `COD-CLR` total · credit `S-seller` (subtotal − commission), `SYS-FEE` (commission + COD fee), `MKT-DLV` delivery.

## Transaction types

| `txn_type` | When | Ledger |
|---|---|---|
| `checkout` | Each payment attempt (MFS or HatPay) or a held COD order | MFS or HatPay success: posts; held: entries stored; failed or COD: none |
| `cod_collected` | COD order delivered | Posts |
| `escrow_release` | Bazar MFS or HatPay order delivered | Posts |
| `refund` | Admin refunds | Posts reversal (back through `MFS-CLR`, or to `W-<buyer>` for a HatPay order) |

## Reconciliation (PDF pages 3–5)

1. Trial balance: total debits = total credits.
2. **Payments match orders:** every order with status paid/packed/out/delivered (MFS or HatPay) has exactly one successful `checkout` whose amount = `orders.total`; for MFS, a `payments` row with `approved_amount = total`; for HatPay, a debit of exactly `total` on the buyer's own `W-` account.
3. **Escrow:** `ESCROW` balance = sum of `total` over Bazar MFS and HatPay orders in paid/packed/out_for_delivery.
4. **Seller payable:** `S-` balance = sum over delivered Bazar orders of (subtotal − commission), minus refunds after delivery.
