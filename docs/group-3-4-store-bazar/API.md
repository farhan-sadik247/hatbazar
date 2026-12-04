# Server API: Store (G3) and Bazar (G4)

Owner: back end (G3) and seller-side developer (G4). All money logic runs on the server; the browser never calls Supabase. The backend is a JSON API under `/api/v1` (Route Handlers in `app/(backend)/api/v1/{catalogue,bag,checkout,orders,seller}/` and `app/(backend)/api/mock-mfs/`, logic in `backend/lib/shop/` and `backend/lib/bazar/`). There are no Server Actions.

Exact request and response bodies, every error and every posting: [`docs/API.md`](../API.md) steps 8 (catalogue and bag), 9 (checkout and Test MFS), 9b (pay from the HatPay wallet), 10 (order states), 11 (seller desk) and 12 (shop rules). Screen contract: [`docs/productisation.md` §15.4 and §15.5](../productisation.md). Postman: folders 8–12. Sign-in and register: [`../group-1-wallet/API.md`](../group-1-wallet/API.md).

Every shop endpoint takes or returns `store`: `"shop"` (Hatbazar Store, Group 3) or `"market"` (Bazar, Group 4). The same endpoints serve both shops.

## Browse (public, no sign-in)

| Method and path | Returns |
|---|---|
| `GET /api/v1/catalogue?store=shop&q=&category=&seller=&in_stock=1&limit=&offset=` | `{ total, limit, offset, categories, rows: [{ id, store, store_name, name, bn, blurb, category, price, unit, stock, stock_note, seller }] }`. `stock_note` is `"Sold out"`, `"Only 3 left"` or `null`. `seller` is `{ seller_code, name, city }` on Bazar items, `null` on Store items |
| `GET /api/v1/catalogue/:id` | One product, same shape. `404 product_not_found` if missing or taken down |

## The bag (customers only)

Two bags per shopper, one per shop. A Bazar bag holds one seller's items. Up to 20 of one item.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/bag?store=shop` | — | `{ shop: Bag }` (both bags without `store`). `Bag` = `{ store, store_name, seller, lines: [{ product_id, name, bn, unit, price, qty, line_total, stock_note, problem }], items, subtotal, ready_for_checkout }` |
| `POST /api/v1/bag` | `{ product_id, qty }` (1–20, default 1; adds to the line) | `{ changed, <store>: Bag }`. `409 bag_other_seller` · `422 not_enough_stock` ("Only 3 left.") · `422 qty_limit` · `404 product_not_found` |
| `PATCH /api/v1/bag/:product_id` | `{ qty }` (0 removes) | The updated bag; same errors |
| `DELETE /api/v1/bag?store=market` | — | Empties that bag |

## Checkout and orders (customers)

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/checkout?store=shop&method=mfs&city=Dhaka` | — | `{ store, store_name, seller, method, city, lines, subtotal, delivery, cod_fee, total, wallet, can_place, problems }`. `method`: `mfs`, `hatpay`, `cod`. For `hatpay`, `wallet` = `{ pay_from, balance, balance_after, enough_balance }`; otherwise `null`. Nothing moves |
| `POST /api/v1/orders` | `{ store, method, city, address }` (address 10–200 characters) | `201 { order, payment, hatpay, next }`. **MFS**: `pending_payment`, `payment = { payment_id, amount, status }` → go to `/mock-pay/<payment_id>`. **HatPay**: `pending_payment`, `hatpay = { order_id, … }` → go to `/orders/<id>/hatpay`. **COD**: `placed`, no payment → go to `/orders/<id>`. `202` held (`high_cod`, COD above Tk 5,000). `422 insufficient_balance` (HatPay, nothing ordered) · `422 bag_empty` · `422 not_enough_stock` / `not_on_sale` · `422 validation` (`fields.address`) |
| `GET /api/v1/orders?store=shop` | — | `{ count, rows: [order] }`, newest first. `order` = `{ order_id, store, store_name, status, method, subtotal, delivery, cod_fee, total, city, address, txn_id, placed_at }` |
| `GET /api/v1/orders/:id` | — | `order` plus `items`, `history` (status timeline), `payments` (Test MFS attempts), `transactions` (ledger rows: checkout, refund, release). The buyer, the order's seller or the ops desk; anyone else `404` |
| `POST /api/v1/orders/:id/pay` | — | A new Test MFS payment for an MFS order still `pending_payment`: `{ order, payment }` → go to `/mock-pay/<payment_id>`. HatPay order `409 pay_with_hatpay` |
| `POST /api/v1/orders/:id/cancel` | `{ reason }` (optional, up to 200) | Only while no money has moved; stock goes back. Paid order `409 cannot_cancel` |
| `POST /api/v1/orders/:id/received` | — | Bazar buyer, order `out_for_delivery`: delivered, escrow released to the seller. Store order `409 not_bazar` |

## Paying an MFS order: Test MFS, then capture

| Method and path | Who | Body | Returns |
|---|---|---|---|
| `GET /api/mock-mfs/payments/:id` | the payer | — | `{ provider: "Test MFS", payment_id, pay_to, amount, status, approved_amount, test_switch, test_credentials }` |
| `POST /api/mock-mfs/payments/:id/pay` | the payer | `{ msisdn: "01700000000", pin: "1111", mode }`, `mode` = `normal` (approve) · `short` (approve Tk 100 less) · `decline` | `{ provider, payment_id, status, amount, approved_amount, reason, return_to: { method: "POST", path: "/api/v1/orders/<order_id>/capture", body: { payment_id } } }`. Wrong test number or PIN `401 mock_pay_wrong_pin`; already decided `409 payment_already_decided` |
| `POST /api/v1/orders/:id/capture` | the buyer | `{ payment_id }` | **The only way an MFS order becomes paid.** The server looks the payment up itself. `200` paid · `202` held (`checkout_velocity`) · `422 payment_declined` or `422 amount_mismatch` (nothing taken, pay again) · `409 payment_used` (each payment counts once) · `409 payment_not_decided` · `409 order_not_payable`. Body: `{ txn_id, status, rule, reason }` |

The browser carries only the payment id back from Test MFS. The thank-you page is not proof: the server checks the amount.

## Paying a HatPay order (the buyer's own wallet)

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/orders/:id/hatpay` | — | Confirm screen: `{ order_id, store, pay_to, amount, fee: 0, pay_from, balance, balance_after, enough_balance, status, payable }`. Nothing moves. `409 not_hatpay` |
| `POST /api/v1/orders/:id/hatpay` | `{ pin }` (the buyer's HatPay PIN) | `200 { status: "success", txn_id, order_status: "paid", amount, balance }` · `202` held (`checkout_velocity`) · `422 insufficient_balance` (nothing taken, the order waits) · `401 wrong_pin` · `429 too_many_attempts` · `409 order_not_payable` |

Two screens, as for every wallet payment: the confirm screen (total, fee, balance after), then the PIN.

## Seller desk (Group 4, sellers only)

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/seller/desk` | — | `{ seller_code, money: { owed_to_you, waiting_in_escrow: { orders, your_share, buyers_paid }, cod_to_collect: { orders, your_share }, note }, orders: { to_pack, to_send, out_for_delivery, delivered, refunded_or_cancelled, waiting_for_payment }, listings: { on_sale, sold_out, taken_down } }`. `owed_to_you` is the `S-<wallet>` ledger balance |
| `GET /api/v1/seller/orders?status=paid` | — | `{ count, rows: [{ order_id, status, your_next_step, method, buyer, deliver_to: { city, address }, items, item_total, commission, your_share, buyer_paid, placed_at, updated_at }] }`. Own orders only |
| `POST /api/v1/orders/:id/advance` | `{ to: "packed" }` or `{ to: "out_for_delivery" }` | The seller's own Bazar order, one step. `409 bad_move` names the next step; `→ delivered` is `403` for a seller |
| `GET /api/v1/seller/listings` | — | `{ count, rows }`: all own listings, including taken down (`on_sale: false`) |
| `POST /api/v1/seller/listings` | `{ name, bn, blurb, category, price, unit, stock }` | `201`, on sale at once. Rules below |
| `PATCH /api/v1/seller/listings/:id` | any of `name`, `bn`, `blurb`, `category`, `price`, `unit`, `active`, `add_stock` | The listing plus `changed` (before → after). Stock changes only through `add_stock` (± whole number); below zero `422 stock_below_zero` |
| `DELETE /api/v1/seller/listings/:id` | — | Taken down (`active: false`); put back with `PATCH { active: true }` |

Listing rules (server, `backend/lib/core/schemas.ts`): `name` 3–80 characters · `bn` one Bangla word, 1–20 characters · `blurb` up to 200 (optional) · `category` letters and spaces, 2–30 (e.g. Textiles) · `price` whole taka 1 – 10,00,000 · `unit` 1–20 characters (each, 5 kg) · `stock` 0–10,000 · `add_stock` −10,000 to 10,000, not 0.

## Ops desk (admin)

| Method and path | Does |
|---|---|
| `GET /api/v1/ops/orders?store=&status=&method=&limit=&offset=` | Every order with buyer and seller |
| `POST /api/v1/orders/:id/advance` | Any order to its next step (Store orders are moved only by the ops desk) |
| `POST /api/v1/orders/:id/cancel` / `refund` | Cancel (no money moved) or refund (`reason` required, 5–200) |
| `GET /api/v1/ops/holds`, `POST /api/v1/ops/holds/:txn_id/release` / `reject` | `checkout_velocity` release → `paid`; `high_cod` release → `placed`; reject → `cancelled`, stock back |

## Shop rules (step 12; thresholds in `backend/lib/shop/rules.ts`)

| Rule | Applies to | Result |
|---|---|---|
| `amount_mismatch` | MFS capture: approved amount ≠ order total | Refused, `422`, pay again |
| `checkout_velocity` | MFS capture and HatPay payment: 5 or more other attempts in 10 minutes | Held, `202`, order `held` |
| `high_cod` | COD order above Tk 5,000 | Held at `POST /orders`, `202`, order `held` |

Charges (`backend/lib/shop/fees.ts`): delivery Tk 60 in Dhaka, Tk 120 elsewhere · COD charge Tk 20 · Bazar commission 5% of the item total (taken from the seller at release).

## Screens that call these

| Route | Group | Calls |
|---|---|---|
| `/store`, `/bazar` | G3, G4 | `GET /catalogue`, `GET /bag` (count), `POST /bag` |
| `/store/p/[id]`, `/bazar/p/[id]` | G3, G4 | `GET /catalogue/:id`, `POST /bag` |
| `/store/bag`, `/bazar/bag` | G3, G4 | `GET /bag?store=`, `PATCH /bag/:product_id`, `DELETE /bag?store=` |
| `/store/checkout`, `/bazar/checkout` | G3, G4 | `GET /checkout`, `POST /orders` |
| `/mock-pay/[id]` | shop core (G3) | `GET` and `POST /api/mock-mfs/payments/:id(/pay)` |
| `/orders/return?order=&payment=` | shop core (G3) | `POST /orders/:id/capture`, `POST /orders/:id/pay` |
| `/orders/[id]/hatpay` | shop core (G3) | `GET` and `POST /orders/:id/hatpay` |
| `/orders` | shop core (G4) | `GET /orders?store=` |
| `/orders/[id]` | shop core (G4) | `GET /orders/:id`, `POST /orders/:id/pay`, `/cancel`, `/received` |
| `/seller` | G4 | `GET /seller/desk` |
| `/seller/orders` | G4 | `GET /seller/orders?status=`, `POST /orders/:id/advance` |
| `/seller/listings` | G4 | `GET`, `POST`, `PATCH`, `DELETE /seller/listings(/:id)` |
| `/seller/profile` | G4 | `GET /me`, `GET /balance` |
| `/ops/orders`, `/ops/holds` | core | ops endpoints above |

## Code map

| File | Role |
|---|---|
| `backend/lib/shop/catalogue.ts`, `bag.ts` | Catalogue and bag (step 8) |
| `backend/lib/shop/checkout.ts`, `orders.ts`, `fees.ts` | Pricing, placing orders, capture, HatPay, Test MFS calls |
| `backend/lib/shop/mock-pay.ts` | The Test MFS provider |
| `backend/lib/shop/fulfilment.ts` | Advance, received, cancel, refund |
| `backend/lib/shop/rules.ts` | Shop-rule thresholds (one place) |
| `backend/lib/bazar/seller.ts` | Seller desk, seller orders, listings |
| `backend/supabase/migrations/*_g3_*.sql`, `*_g4_*.sql` | `bag_set()`, `place_order()`, `capture_payment()`, `advance_order()`, `cancel_order()`, `refund_order()`, `restock_product()`, `pay_order_hatpay()` |
| `backend/tests/shop/`, `backend/tests/bazar/` | Tests |
