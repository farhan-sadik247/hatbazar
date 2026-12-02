# Server API: Store (G3) and Bazar (G4)

Owner: back end (G3) and seller-side developer (G4). Login, register and session are as in `../STACK.md`.

**Built so far (backend):** part 1, the catalogue and the bag ([`docs/API.md` step 8](../API.md)); part 2, checkout, orders and Test MFS ([step 9](../API.md)): `GET /api/v1/checkout`, `POST`/`GET /api/v1/orders`, `GET /api/v1/orders/:id`, `POST /api/v1/orders/:id/pay`, `POST /api/v1/orders/:id/capture` (capturePayment), `GET`/`POST /api/mock-mfs/payments/:id(/pay)`. `amount_mismatch` is enforced at capture. Part 3, order states ([step 10](../API.md)): `POST /api/v1/orders/:id/advance` (ops; Bazar seller up to out for delivery), `/received` (Bazar buyer, releases escrow), `/cancel`, `/refund` (ops), `GET /api/v1/ops/orders`; COD collection and escrow release post on delivery. Part 4, the seller desk ([step 11](../API.md)): `GET /api/v1/seller/desk`, `GET /api/v1/seller/orders`, `GET`/`POST /api/v1/seller/listings`, `PATCH`/`DELETE /api/v1/seller/listings/:id` (restock with `add_stock`). Part 5, the shop rules ([step 12](../API.md)): `high_cod` holds a COD order above Tk 5,000 at checkout, `checkout_velocity` holds the checkout after 5 payment attempts in 10 minutes; both are released or rejected on the ops holds desk, which moves the order. Seeding the 21-day shop history (part 6) follows. Part 7, pay from the HatPay wallet ([step 9b](../API.md)): `method: "hatpay"` on checkout and orders, `GET`/`POST /api/v1/orders/:id/hatpay` (the confirm screen, then the PIN); the total comes straight from the buyer's own wallet, no Test MFS. The tables below are the original plan, with part 7 added.

## Shopper actions

| Action / route | Input | Does | Output / errors |
|---|---|---|---|
| `GET /store`, `GET /bazar` | `q`, `c` (category) | Lists products from the DB | Page |
| `addToBag` | product_id, qty | Checks stock; Bazar: refuses a second seller in the same bag | Flash; "Only 3 left", "Your Bazar bag holds items from …" |
| `setQty` | product_id, qty (0 removes) | Updates the bag | Back to checkout |
| `GET /[store]/checkout` | `method` (`mfs`, `hatpay`, `cod`), `city` | Server computes subtotal, delivery, COD fee, total; for `hatpay` also the wallet balance before and after | Checkout page |
| `placeOrder` | method, city, address | Recomputes everything from the DB, creates order + items, reserves stock, clears bag. MFS: creates a payment and redirects to Test MFS. HatPay: refused (`insufficient_balance`, nothing ordered) if the wallet holds less than the total, otherwise `pending_payment`. COD: `high_cod` check, then `placed` or `held` | Redirect to `/mock-pay/[id]`, the HatPay PIN screen or `/orders/[id]` |
| `GET /orders/return?payment=` | payment id | **capturePayment** (see below) | Redirect to the order with a message |
| `payAgain` | order id | New payment for a `pending_payment` MFS order (a HatPay order gets `409 pay_with_hatpay`) | Redirect to Test MFS |
| `GET /orders/[id]/hatpay` | order id | HatPay confirm screen: pay to, total, fee (free), wallet balance before and after. Nothing moves | Confirm screen, then the PIN screen |
| `payHatpay` | order id, PIN | **payOrderHatpay** (see below) | Order page with a message |
| `confirmDelivered` | order id | Bazar buyer only, when `out_for_delivery`; releases escrow | Order page |

### capturePayment (the only place an MFS order becomes paid)

1. `lookup(payment_id)` from the mock service: `{ status, amount, order_id }`.
2. Payment must belong to this buyer and this order, order must be `pending_payment`.
3. `declined` → `checkout` row `failed` with reason; audit `payment_failed`.
4. `amount ≠ order.total` → `failed`, rule `amount_mismatch`; audit `payment_rejected`.
5. `checkout_velocity` fires → `held`, entries stored; order `held`; audit `hold_placed`.
6. Otherwise `post_transaction()`; order `paid`; audit `payment_validated`, `order_paid`.

### payOrderHatpay (the only place a HatPay order becomes paid)

`POST /api/v1/orders/:id/hatpay { pin }` → `pay_order_hatpay()` (`g3_hatpay_checkout.sql`).

1. The order must be the buyer's, `method = hatpay`, `pending_payment` (`404` / `409 not_hatpay` / `409 order_not_payable`).
2. The PIN is checked first, with the same wrong-PIN limits as sign-in (`401 wrong_pin`, `429 too_many_attempts`). Nothing is recorded for a wrong PIN.
3. Under the wallet's per-payer lock (the same lock as `wallet_payment()`), audit `checkout_attempt`, then:
4. `checkout_velocity` fires (5 or more earlier attempts in 10 minutes, Test MFS payments and HatPay checkouts counted together) → `held`, entries stored, order `held`; audit `hold_placed`. `202`.
5. The wallet would go below zero → `checkout` row `failed`, nothing posted, the order still waits; audit `checkout_refused`. `422 insufficient_balance`.
6. Otherwise post `W-<buyer>` → `SHOP-REV` + `SHOP-DLV` (Store) or `ESCROW` (Bazar); order `paid`; audit `checkout_posted`, `order_paid`. `200`.

## Seller actions (G4)

| Action | Does |
|---|---|
| `GET /seller` | Held in escrow, COD due, released balance; own orders; own listings |
| `addListing` | name, Bangla tile word, price, stock, category, unit, blurb; audit `listing_added` |
| `advanceOrder` | Own order: `paid`/`placed` → `packed` → `out_for_delivery` (not `delivered`) |

## Ops (admin) actions

| Action | Does |
|---|---|
| `advanceOrder` | Any order to its next state (Store orders are moved by ops) |
| `refundOrder` | Reversal posting + `refunded`, or `cancelled` if no money moved. The money goes back the way it came: through the MFS (`MFS-CLR`) for MFS and COD orders, to the buyer's wallet (`W-<buyer>`) for HatPay orders |
| `releaseHold` / `rejectHold` | `checkout_velocity` (MFS or HatPay): post stored entries → `paid`. `high_cod`: → `placed`. Reject → `cancelled`, stock returned |
| `writeExport` | CSV + dictionary |

## Mock payment service: Test MFS

Lives in `app/(backend)/api/mock-mfs/` and its own `payments` table. The shop server talks to it like an outside provider.

| Call | Request | Response |
|---|---|---|
| `POST /api/mock-mfs/payments` | `{ order_id, amount, merchant: "SHOP" \| "ESCROW" }` | `{ payment_id: "PAY7KX2A", pay_url: "/mock-pay/PAY7KX2A" }` |
| Page `GET /mock-pay/[id]` | — | Amount, merchant, test MFS number + PIN fields, test switch |
| `POST /mock-pay/[id]` | `msisdn`, `pin`, `mode` = `normal` \| `short` \| `decline` | Sets status; redirects the browser to `/orders/return?payment=PAY7KX2A` |
| `GET /api/mock-mfs/payments/[id]` | — | `{ id, order_id, status: "authorized" \| "declined", amount, reason }` |

Test switch meanings: `normal` approves the full amount; `short` approves Tk 100 less (to demonstrate `amount_mismatch`); `decline` declines. Test credentials: MFS number `01700000000`, PIN `1111`.

## Public files

`GET /export/transactions.csv`, `GET /export/data_dictionary.csv` (read-only, for Google Sheets).
