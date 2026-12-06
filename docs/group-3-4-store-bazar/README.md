# Groups 3 and 4: Hatbazar Store and Hatbazar Bazar

Two products inside the one Hatbazar website, sharing a shop core:

- **Hatbazar Store (Group 3):** one brand's own pantry and home goods. Pay by MFS (mock) or cash on delivery. An order is paid only after the server validates the payment.
- **Hatbazar Bazar (Group 4):** many sellers. The buyer's money is held in escrow and released to the seller only after delivery.

Each group is marked on its own product: own demo transaction, own dashboard (`product_line = shop` or `market`), own memo and defence. Install, run and test accounts: the [root README](../../README.md).

## What each group owns in the repo

| Area | Path | Owner |
|---|---|---|
| Store pages (catalogue, product, bag, checkout) | `app/(frontend)/store/` | G3 |
| Bazar pages, seller desk | `app/(frontend)/bazar/`, `app/(frontend)/seller/`, `frontend/components/seller/` | G4 |
| Shop core: bag, checkout, payment validation, order states, shop rules, the shared screens | `backend/lib/shop/`, `app/(frontend)/orders/`, `app/(frontend)/mock-pay/`, `frontend/components/shop/` | G3 + G4 (one reviewer from each) |
| Seller desk, seller orders, listings | `backend/lib/bazar/seller.ts`, `app/(backend)/api/v1/seller/` | G4 (seller-side developer) |
| Migrations | `backend/supabase/migrations/*_g3_*`, `*_g4_*` | each group |
| Seed scenarios | `backend/scripts/seed/store.ts`, `backend/scripts/seed/bazar.ts` | each group |
| Tests | `backend/tests/shop/`, `backend/tests/bazar/` | each group |

Branches: `g3/<topic>`, `g4/<topic>`. See [`WORKFLOW.md`](../WORKFLOW.md).

Mock payment page ("Test MFS"): test MFS number `01700000000`, PIN `1111`; a test switch approves, returns a different amount, or declines.

## Try it in five minutes

**Store (Group 3)**
1. Sign in as `01711000001`, add tea and honey to the bag, open checkout: items, delivery fee and total show before paying.
2. Pay by MFS → Test MFS → approve. The order shows **Paid** only after the server checks the payment id and amount.
3. Try again with "Return a different amount": the order stays unpaid, rule `amount_mismatch`.
4. Ops desk: move the order Packed → Out for delivery → Delivered; refund one.

**Bazar (Group 4)**
1. Buy a saree from Tangail Taant Ghar, pay by MFS. Seller desk (`01611000001`) shows the money as **held in escrow**.
2. Seller marks Packed, then hands to courier.
3. Buyer taps "I received it": escrow releases; the ledger slip shows seller payable, commission and delivery income.
4. A cash-on-delivery basket above Tk 5,000 is held with `high_cod` until the ops desk releases it.

## Documents

[PRODUCT.md](PRODUCT.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [DATA_MODEL.md](DATA_MODEL.md) · [ORDER_STATES.md](ORDER_STATES.md) · [API.md](API.md) · [CONTROLS.md](CONTROLS.md) · [DATA_DICTIONARY.md](DATA_DICTIONARY.md) · [SELLER.md](SELLER.md) · [DEMO.md](DEMO.md) · [MEMO.md](MEMO.md)
