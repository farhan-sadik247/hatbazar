# Architecture: Store (G3) and Bazar (G4)

Owners: back end (G3) and seller-side developer (G4), front end for screens. Foundation: `../STACK.md`.

## How the shared site serves two shop products

| Shared core (both groups own it together) | Store only (G3) | Bazar only (G4) |
|---|---|---|
| Login, register + vault, catalogue engine, cart, checkout, mock payment page, payment validation, order states, refunds, audit, export, ops desk | `/store` catalogue of Hatbazar's own products; revenue accounts `SHOP-*` | `/bazar` catalogue by seller; seller desk; escrow account; release on delivery |

Rule for the shared core: a change needs a reviewer from **both** groups.

Every row carries `store = 'shop' | 'market'` (orders, products) and `product_line = 'shop' | 'market'` (transactions, export) so each group's dashboard filters cleanly.

## Screen map

| Id | Screen | Route | Role |
|---|---|---|---|
| — | Landing | `/` | anyone |
| W1–W2 | Sign in: PIN, code | `/login`, `/login/code` | anyone |
| S1 | Store catalogue | `/store` (`?q=`, `?c=`) | anyone |
| — | Store product | `/store/p/[id]` | anyone |
| B1 | Bazar product + escrow note | `/bazar/p/[id]` | anyone |
| — | Bazar catalogue | `/bazar` | anyone |
| S2 | Bag and checkout | `/store/checkout`, `/bazar/checkout` | shopper |
| S3 | Mock payment page | `/hatpay/[paymentId]` | shopper |
| S4, B3 | Order: status track, items, payments, audit trail | `/orders/[id]` | buyer, seller, admin |
| — | My orders | `/orders` | shopper |
| B2 | Seller desk: held funds, orders, listings | `/seller` | seller |
| O1 | Ops: holds | `/ops/holds` | admin |
| — | Ops: orders (advance, refund) | `/ops/orders` | admin |
| — | Ops: overview + trial balance, transactions, audit, KYC, export | `/ops/...` | admin |
| O2 | Ops: dashboard preview (filter Store / Bazar) | `/ops/dashboard` | admin |

## One paid order, layer by layer

```
S2 checkout ──items, method=mfs, city──▶ placeOrder()
     server recomputes subtotal, delivery, COD fee, total from the DB (never from the form)
     order row: status pending_payment; audit order_created
     mock MFS createPayment(order_id, total) → payment_id; audit payment_started
S3 Hatbazar Pay page ──test PIN, switch──▶ mock MFS authorize(payment_id)
     redirect to /orders/return?payment=PAY… (reference only)
Server capturePayment()
     lookup(payment_id) → { status, amount, order_id }
     declined                 → transaction failed, order stays pending_payment, audit payment_failed
     amount ≠ order total     → failed, rule amount_mismatch, order stays unpaid, audit payment_rejected
     checkout_velocity fires  → held with pending entries, order held, audit hold_placed
     otherwise                → post_transaction(); order paid; audit payment_validated + order_paid
S4 order page ◀── "Payment checked by the server. Order 50213 is paid."
```

"The thank-you page is not proof": the browser only carries the payment reference back; the server asks the mock service for the amount itself.

## Code ownership

| Path | Owner |
|---|---|
| `app/store`, `app/bazar`, `app/orders`, `components/` | Front end (G3 + G4) |
| `lib/orders.ts`, `lib/payments.ts`, `lib/ledger.ts`, `app/api/mock-mfs`, migrations | Back end (G3) |
| `app/seller`, `lib/escrow.ts`, `lib/listings.ts` | Seller-side developer (G4) |
| `lib/rules.ts`, `tests/` | Risk leads (G3 + G4) |
| `scripts/seed.ts`, `lib/export.ts` | Data leads (G3 + G4) |
| `lib/config.ts` | Product leads approve |
