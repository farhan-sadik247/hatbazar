# Demo day: Store (G3) and Bazar (G4)

Each group runs its own ten minutes with its own live transaction.

## Set-up

- Laptop A: shopper `01711000001` signed out, on `/store` (G3) or `/bazar` (G4).
- Laptop B (or second browser): ops desk `01511000001` on Orders, Audit log, Export; Looker Studio filtered to the group's `product_line`.
- G4 only: seller `01611000001` signed in on `/seller`.
- Backup: phone hotspot, and `npm run dev` on a laptop if the hosted site is down.

## Group 3: Store

| Time | Who | Show | Say |
|---|---|---|---|
| 0:00 | Product | Landing → Store | "Group 3, Hatbazar Store, for Tasnim in Dhanmondi." |
| 0:30 | Front end | Sign in; bag with tea + honey; checkout | "Items, delivery Tk 60 and the total are visible before paying; MFS and cash on delivery are both offered." |
| 2:00 | Front end | Pay by MFS → Hatbazar Pay → approve | |
| 3:30 | Front end | Order page: "Payment checked by the server. Order 5xxxx is paid." | Read the order and transaction ids |
| 4:30 | Back end | Transaction slip | "MFS clearing debited, Store sales and delivery income credited; the amount equals the order total." |
| 6:30 | Risk | Audit trail on the order; then a prepared `amount_mismatch` order | "`payment_validated`, `order_paid`. Here the service returned Tk 100 less: still unpaid." |
| 8:00 | Data | Write export → dashboard (Store filter) | One number: success rate by method, or held by rule |
| 9:30 | Product | — | The memo's decision |

## Group 4: Bazar

| Time | Who | Show | Say |
|---|---|---|---|
| 0:00 | Product | Bazar | "Group 4, Hatbazar Bazar: the buyer's money waits in escrow until delivery." |
| 0:30 | Front end | Product page with the escrow note; bag; checkout | Delivery and total before paying |
| 2:00 | Front end | Pay by MFS → approve | |
| 3:30 | Seller dev | Seller desk: held in escrow went up | "Paid, but not mine yet." Mark packed, hand to courier |
| 4:30 | Front end | Buyer: "I received it" (confirm dialog) | |
| 5:30 | Back end | Escrow-release slip | "Escrow debited 4,860; seller 4,560, commission 240, delivery 60." |
| 6:30 | Risk | Audit trail; prepared `high_cod` hold on `/ops/holds` | "Only the ops desk can release it." |
| 8:00 | Data | Dashboard (Bazar filter) | One number |
| 9:30 | Product | — | The memo's decision |

## Defence

| Role | Question | Answer with |
|---|---|---|
| Product | Which licence? Why no real funds? | G3: MFS + PSO for cards. G4: escrow-holding institution + collecting MFS/PSO |
| Front end | Where are total and delivery fee shown? | Checkout S2, before the pay button |
| Back end | Why is this order allowed to be paid? | Server looked up the payment id and the amount equalled the total |
| Seller dev (G4) | Why can't a seller release escrow? | Only buyer or ops can move to delivered (`ORDER_STATES.md`) |
| Risk | The three rules and the next hold | `CONTROLS.md`; `hold_placed` at contain |
| Data | Which column is missing on purpose? | No names, addresses, PIN, code, NID, card numbers |
