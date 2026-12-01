# Server API: Store (G3) and Bazar (G4)

Owner: back end (G3) and seller-side developer (G4). Login, register and session are as in `../STACK.md`.

**Built so far (backend):** part 1, the catalogue and the bag ([`docs/API.md` step 8](../API.md)); part 2, checkout, orders and Test MFS ([step 9](../API.md)): `GET /api/v1/checkout`, `POST`/`GET /api/v1/orders`, `GET /api/v1/orders/:id`, `POST /api/v1/orders/:id/pay`, `POST /api/v1/orders/:id/capture` (capturePayment), `GET`/`POST /api/mock-mfs/payments/:id(/pay)`. `amount_mismatch` is enforced at capture. Part 3, order states ([step 10](../API.md)): `POST /api/v1/orders/:id/advance` (ops; Bazar seller up to out for delivery), `/received` (Bazar buyer, releases escrow), `/cancel`, `/refund` (ops), `GET /api/v1/ops/orders`; COD collection and escrow release post on delivery. Part 4, the seller desk ([step 11](../API.md)): `GET /api/v1/seller/desk`, `GET /api/v1/seller/orders`, `GET`/`POST /api/v1/seller/listings`, `PATCH`/`DELETE /api/v1/seller/listings/:id` (restock with `add_stock`). Part 5, the shop rules ([step 12](../API.md)): `high_cod` holds a COD order above Tk 5,000 at checkout, `checkout_velocity` holds the checkout after 5 payment attempts in 10 minutes; both are released or rejected on the ops holds desk, which moves the order. Seeding the 21-day shop history (part 6) follows. The tables below are the original plan.

## Shopper actions

| Action / route | Input | Does | Output / errors |
|---|---|---|---|
| `GET /store`, `GET /bazar` | `q`, `c` (category) | Lists products from the DB | Page |
| `addToBag` | product_id, qty | Checks stock; Bazar: refuses a second seller in the same bag | Flash; "Only 3 left", "Your Bazar bag holds items from …" |
| `setQty` | product_id, qty (0 removes) | Updates the bag | Back to checkout |
| `GET /[store]/checkout` | `method`, `city` | Server computes subtotal, delivery, COD fee, total | Checkout page |
| `placeOrder` | method, city, address | Recomputes everything from the DB, creates order + items, reserves stock, clears bag. MFS: creates a payment and redirects to Test MFS. COD: `high_cod` check, then `placed` or `held` | Redirect to `/mock-pay/[id]` or `/orders/[id]` |
| `GET /orders/return?payment=` | payment id | **capturePayment** (see below) | Redirect to the order with a message |
| `payAgain` | order id | New payment for a `pending_payment` order | Redirect to Test MFS |
| `confirmDelivered` | order id | Bazar buyer only, when `out_for_delivery`; releases escrow | Order page |

### capturePayment (the only place an MFS order becomes paid)

1. `lookup(payment_id)` from the mock service: `{ status, amount, order_id }`.
2. Payment must belong to this buyer and this order, order must be `pending_payment`.
3. `declined` → `checkout` row `failed` with reason; audit `payment_failed`.
4. `amount ≠ order.total` → `failed`, rule `amount_mismatch`; audit `payment_rejected`.
5. `checkout_velocity` fires → `held`, entries stored; order `held`; audit `hold_placed`.
6. Otherwise `post_transaction()`; order `paid`; audit `payment_validated`, `order_paid`.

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
| `refundOrder` | Reversal posting + `refunded`, or `cancelled` if no money moved |
| `releaseHold` / `rejectHold` | `checkout_velocity`: post stored entries → `paid`. `high_cod`: → `placed`. Reject → `cancelled`, stock returned |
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
