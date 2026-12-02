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
| S3 | Mock payment page | `/mock-pay/[paymentId]` | shopper |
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
S3 Test MFS page ──test PIN, switch──▶ mock MFS authorize(payment_id)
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

## Paid from the HatPay wallet instead (part 7)

```
S2 checkout ──items, method=hatpay, city──▶ placeOrder()
     server prices the bag; wallet balance < total → 422 insufficient_balance, nothing ordered
     order row: status pending_payment; audit order_placed
HatPay confirm screen ◀── GET /orders/:id/hatpay: pay to, total, fee 0, balance before and after
HatPay PIN screen ──PIN──▶ POST /orders/:id/hatpay
     server checks the PIN (sign-in wrong-PIN limits)
     pay_order_hatpay(), under the wallet's per-payer lock; audit checkout_attempt
     checkout_velocity fires  → held with pending entries, order held, audit hold_placed
     not enough balance       → transaction failed, order stays pending_payment, audit checkout_refused
     otherwise                → debit W-<buyer>, credit SHOP-REV + SHOP-DLV or ESCROW; order paid;
                                audit checkout_posted + order_paid
S4 order page ◀── "Paid from your HatPay wallet. Order 50213 is paid."
```

No Test MFS and no `payments` row: the money never leaves Hatbazar's own ledger. Delivery, escrow release, cancel and refund follow the MFS path; a refund credits the wallet instead of `MFS-CLR`.

## Code ownership

| Path | Owner |
|---|---|
| `app/(frontend)/store`, `app/(frontend)/bazar`, `app/(frontend)/orders`, `frontend/components/` | Front end (G3 + G4) |
| `backend/lib/orders.ts`, `backend/lib/payments.ts`, `backend/lib/ledger.ts`, `app/(backend)/api/mock-mfs`, migrations | Back end (G3) |
| `app/(frontend)/seller`, `backend/lib/escrow.ts`, `backend/lib/listings.ts` | Seller-side developer (G4) |
| `backend/lib/rules.ts`, `backend/tests/` | Risk leads (G3 + G4) |
| `backend/scripts/seed.ts`, `backend/lib/export.ts` | Data leads (G3 + G4) |
| `backend/lib/config.ts` | Product leads approve |
