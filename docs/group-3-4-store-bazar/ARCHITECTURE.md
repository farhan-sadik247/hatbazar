# Architecture: Store (G3) and Bazar (G4)

Owners: back end (G3) and seller-side developer (G4), front end for screens. Foundation: `../STACK.md`.

## How the shared site serves two shop products

| Shared core (both groups own it together) | Store only (G3) | Bazar only (G4) |
|---|---|---|
| Login, register + vault, catalogue engine, cart, checkout, mock payment page, payment validation, order states, refunds, audit, export, ops desk | `/store` catalogue of Hatbazar's own products; revenue accounts `SHOP-*` | `/bazar` catalogue by seller; seller desk; escrow account; release on delivery |

Rule for the shared core: a change needs a reviewer from **both** groups.

Every row carries `store = 'shop' | 'market'` (orders, products) and `product_line = 'shop' | 'market'` (transactions, export) so each group's dashboard filters cleanly.

## Screen map

Pages are in `app/(frontend)/` (brackets are route groups, not part of the URL). Shared screens are one component in `frontend/components/shop/` that takes `store: "shop" | "market"`; the Store and Bazar pages are thin wrappers around it.

| Id | Screen | Route | Role | Built by |
|---|---|---|---|---|
| — | Landing | `/` | anyone | core (on `main`) |
| W1–W2 | Sign in: PIN, then code | `/login` | anyone | core (on `main`) |
| S1 | Store catalogue | `/store` | anyone | G3 (shared component) |
| — | Store product | `/store/p/[id]` | anyone | G3 (shared component) |
| — | Store bag | `/store/bag` | customer | G3 (shared component) |
| S2 | Store checkout | `/store/checkout` | customer | G3 (shared component) |
| — | Bazar catalogue (seller and city on tiles) | `/bazar` | anyone | G4 page, G3 component |
| B1 | Bazar product + escrow note | `/bazar/p/[id]` | anyone | G4 page, G3 component |
| — | Bazar bag (one seller) | `/bazar/bag` | customer | G4 page, G3 component |
| — | Bazar checkout ("From <seller>") | `/bazar/checkout` | customer | G4 page, G3 component |
| S3 | Test MFS payment page | `/mock-pay/[paymentId]` | customer | shop core, G3 |
| — | Back from Test MFS: the server checks the payment | `/orders/return?order=&payment=` | customer | shop core, G3 |
| — | Pay from the HatPay wallet: confirm, then PIN | `/orders/[id]/hatpay` | customer | shop core, G3 |
| — | My orders | `/orders` | customer | shop core, G4 |
| S4, B3 | Order: status track, items, payments, ledger rows; pay, cancel, "I received it" | `/orders/[id]` | buyer, seller, admin | shop core, G4 |
| B2 | Seller desk: owed to you, escrow, COD to collect, counts | `/seller` | seller | G4 |
| — | Seller orders: pack, hand to courier | `/seller/orders` | seller | G4 |
| — | Seller listings: add, edit, restock, take down | `/seller/listings` | seller | G4 |
| — | Seller profile | `/seller/profile` | seller | G4 |
| O1 | Ops: holds (`checkout_velocity`, `high_cod`) | `/ops/holds` | admin | core |
| — | Ops: orders (advance, cancel, refund) | `/ops/orders` | admin | core |
| — | Ops: overview + trial balance, transactions, audit, KYC, export | `/ops/...` | admin | core |
| O2 | Ops: dashboard preview (filter Store / Bazar) | `/ops/dashboard` | admin | core |

## One paid order, layer by layer

```
S2 checkout ──GET /api/v1/checkout?store=&method=mfs&city=──▶ server prices the bag (delivery, COD charge, total)
            ──POST /api/v1/orders {store, method: mfs, city, address}──▶ place_order()
     server re-prices everything from the DB (never from the form), reserves stock, empties the bag
     order row: status pending_payment; audit order_placed
     Test MFS payment created for the total → { payment_id }
S3 /mock-pay/PAY… ──POST /api/mock-mfs/payments/:id/pay {test number, PIN, switch}──▶ Test MFS decides
     returns only the payment id and where to go back; the browser goes to /orders/return?order=&payment=
Server capture ──POST /api/v1/orders/:id/capture {payment_id}──▶ capture_payment()
     the server looks the payment up itself → { status, approved amount, order }
     declined                 → checkout row failed, order stays pending_payment, audit payment_failed (422)
     amount ≠ order total     → failed, rule amount_mismatch, order unpaid, audit payment_rejected (422)
     checkout_velocity fires  → held with stored entries, order held, audit hold_placed (202)
     otherwise                → post_transaction(); order paid; audit payment_validated + order_paid (200)
S4 /orders/[id] ◀── "Payment checked by the server. Order 50213 is paid."
```

"The thank-you page is not proof": the browser only carries the payment reference back; the server asks the mock service for the amount itself.

## Paid from the HatPay wallet instead (part 7)

```
S2 checkout ──POST /api/v1/orders {method: hatpay}──▶ place_order()
     wallet balance < total → 422 insufficient_balance, nothing ordered
     order row: status pending_payment; audit order_placed
/orders/[id]/hatpay confirm ◀── GET /api/v1/orders/:id/hatpay: pay to, total, fee 0, balance before and after
/orders/[id]/hatpay PIN ──POST /api/v1/orders/:id/hatpay {pin}──▶
     server checks the PIN (sign-in wrong-PIN limits)
     pay_order_hatpay(), under the wallet's per-payer lock; audit checkout_attempt
     checkout_velocity fires  → held with stored entries, order held, audit hold_placed (202)
     not enough balance       → checkout row failed, order stays pending_payment, audit checkout_refused (422)
     otherwise                → debit W-<buyer>, credit SHOP-REV + SHOP-DLV or ESCROW; order paid;
                                audit checkout_posted + order_paid (200)
S4 /orders/[id] ◀── "Paid from your HatPay wallet. Order 50213 is paid."
```

No Test MFS and no `payments` row: the money never leaves Hatbazar's own ledger. Delivery, escrow release, cancel and refund follow the MFS path; a refund credits the wallet instead of `MFS-CLR`.

## Code ownership

| Path | Owner |
|---|---|
| `app/(frontend)/store/` | Front end, G3 |
| `app/(frontend)/bazar/`, `app/(frontend)/seller/`, `frontend/components/seller/` | Front end, G4 |
| `app/(frontend)/orders/`, `app/(frontend)/mock-pay/`, `frontend/components/shop/` | Shop core: front end of G3 and G4 (one reviewer from each) |
| `backend/lib/shop/` (`catalogue`, `bag`, `checkout`, `orders`, `fulfilment`, `mock-pay`), `app/(backend)/api/v1/{catalogue,bag,checkout,orders}`, `app/(backend)/api/mock-mfs`, `*_g3_*.sql` | Back end (G3) |
| `backend/lib/bazar/seller.ts`, `app/(backend)/api/v1/seller`, `*_g4_*.sql` | Seller-side developer (G4) |
| `backend/lib/shop/rules.ts`, `backend/tests/shop/`, `backend/tests/bazar/` | Risk leads (G3 + G4) |
| `backend/scripts/seed/store.ts`, `bazar.ts`, `orders.ts`, `catalogue.ts` | Data leads (G3 + G4) |
| `backend/lib/shop/fees.ts` (delivery, COD charge, commission) | Product leads approve |
