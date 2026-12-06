# Controls: Store (G3) and Bazar (G4)

Owners: risk and QA leads of both groups. Pages 6–8 of each group's PDF.

## 1. KYC vault boundary

| Store | May hold | Never holds |
|---|---|---|
| Profile (`users`) | Name, city, tier, masked id, consent | Full NID, NID image, PIN, code |
| KYC vault (`kyc.kyc_checks`) | NID fingerprint, match result, sanction tick, check time | The catalogue, orders, campaign data, the export |
| Orders | Buyer id, delivery city and address, items, totals | NID, PIN, card number |
| Audit log | Who, what, when, which rule, transaction id, order id | PIN, code, NID, card number |
| Export | City, channel, method, amounts, status, rule name, order id/status | PIN, code, NID, full card number, names, addresses |

Sellers (G4) go through the same mock e-KYC. The shop and the export see only a city and a tier.

## 2. Three fraud rules (shops)

Thresholds decided (D6, 2026-11-30). Same rules for Store and Bazar; the `product_line` tells them apart.

| Rule | Condition | Action | Audit line |
|---|---|---|---|
| `amount_mismatch` | The payment service returns an amount different from the order total | **Refuse.** `checkout` row `failed`; order stays `pending_payment`; nothing posts | `payment_rejected`, rule `amount_mismatch` |
| `checkout_velocity` | 5 or more payment attempts by one account in 10 minutes → the next is held. Test MFS payments and HatPay wallet checkouts are counted together, so switching method does not reset the count | **Hold.** Order `held`; entries stored; buyer not charged (for HatPay, the wallet is debited only if the ops desk releases it) | `hold_placed`, rule `checkout_velocity` |
| `high_cod` | A cash-on-delivery order total above Tk 5,000 | **Hold** until the ops desk releases it | `hold_placed`, rule `high_cod` |

**Who may release a `high_cod` hold:** only the ops desk (`admin`). Sellers and shoppers cannot. Release → `placed`; reject → `cancelled` and stock returned.

Also enforced (not counted as one of the three rules, but tested): the order is paid only on the server; escrow releases only on `delivered`; a seller cannot mark their own order delivered.

### Paying from the HatPay wallet (part 7)

A HatPay order is paid from the buyer's own `W-` account, never from anyone else's, and only through `pay_order_hatpay()`:

| Control | How |
|---|---|
| Confirm before PIN (hard rule 9) | The checkout shows goods, delivery, the total, the fee (free) and the balance before and after; the PIN is a separate step (`POST /api/v1/orders/:id/hatpay`) |
| PIN | The buyer's HatPay PIN, checked by the server with the same wrong-PIN limits as sign-in (per device, per wallet, in total). A wrong PIN records nothing and moves nothing |
| Not enough balance | **Refuse.** Placing the order is refused up front (`422`, nothing reserved); at payment, a `checkout` row `failed`, nothing posts, the order keeps waiting. Audit `checkout_refused` |
| One payment at a time | The same per-wallet lock as Group 1's `wallet_payment()`, so a shop checkout and a send cannot both spend the same taka |
| Paid once | Only a `pending_payment` HatPay order can be paid; a second attempt is refused (`409`) |
| Refund | Back to the same wallet (credit `W-<buyer>`), never through the MFS |
| Reconciliation | `payments_match` checks each paid HatPay order's checkout debited exactly the total from the buyer's own wallet |

Known gap (decided to leave for now): Group 1's wallet rules (`velocity`, `amount_spike`) count wallet payments only and do not see shop checkouts, so a large HatPay checkout is not checked against the wallet's usual spending. `checkout_velocity` still limits how often one buyer can try.

## 3. Audit log

Insert-only (database triggers). Events: `order_placed`, `payment_validated`, `payment_failed`, `payment_rejected` (MFS capture), `checkout_attempt`, `checkout_posted`, `checkout_refused` (HatPay), `order_paid`, `hold_placed`, `hold_released`, `hold_rejected`, `order_packed`, `order_out_for_delivery`, `order_delivered`, `order_refunded`, `order_cancelled`, `listing_added`, `listing_updated`, `listing_taken_down`, `listing_back_on_sale`, `export_written`, plus the login events. Delivery money shows as a `cod_collected` or `escrow_release` transaction, not a separate audit event.

Sample lines for the PDF:

| at | actor | action | txn_id | order | rule | detail |
|---|---|---|---|---|---|---|
| 2026-11-16T19:02:00+06:00 | 01711000013 | payment_rejected | J4TQ8WNA | 50190 | amount_mismatch | service amount Tk 3,220, order total Tk 3,320 |
| 2026-11-27T20:10:00+06:00 | 01711000011 | hold_placed | Q2MZ6BNW | 50241 | high_cod | cash-on-delivery basket Tk 6,640 is above Tk 5,000 |

## 4. Playbook: one held case

### Group 3: `checkout_velocity`
Reproduce: one shopper starts six payments for the same order within 10 minutes (decline the first five on the test switch, approve the sixth).

| Step | What happens | Audit |
|---|---|---|
| **Detect** | Sixth attempt trips the rule at the capture (`POST /api/v1/orders/:id/capture`) or the HatPay payment; shopper sees "Held for review, your wallet was not charged" | `checkout_attempt` (HatPay) or the capture's `hold_placed` |
| **Contain** | Order `held`, entries stored, nothing posts | **`hold_placed`** |
| **Eradicate** | Ops reads the attempts: many declines then success can mean card/wallet testing. Reject and contact the shopper | `hold_rejected` |
| **Recover** | If genuine (shopper kept mistyping the PIN): release → order paid | `hold_released`, `order_paid` |
| **Lessons** | If most holds are released, count only declined attempts, or raise the limit | — |

### Group 4: `high_cod`
Reproduce: buy a cane armchair (Tk 6,500) cash on delivery.

| Step | What happens | Audit |
|---|---|---|
| **Detect** | Placing the order sees a COD basket above Tk 5,000 | `order_placed` |
| **Contain** | Order `held`; seller does not see it to pack | **`hold_placed`** |
| **Eradicate** | Ops calls the buyer (test: checks order history and city). Fake or unreachable → reject | `hold_rejected`, `order_cancelled` |
| **Recover** | Confirmed → release; order `placed`; seller packs | `hold_released` |
| **Lessons** | If most high-COD orders are genuine and delivered, raise the limit for repeat buyers (memo topic) | — |

## 5. Test cases

| # | Test | Expected |
|---|---|---|
| T1 | Pay with test switch "Return Tk 100 less" | `failed`, `amount_mismatch`, order unpaid, no ledger lines |
| T2 | Close the browser on Test MFS after approving | Order still `pending_payment` until the capture (`POST /api/v1/orders/:id/capture`, sent by the `/orders/return` page or "Pay again") runs on the server |
| T3 | Six payment attempts in 10 minutes | Sixth held, `hold_placed` |
| T4 | COD order Tk 5,001 | Held, `high_cod` |
| T5 | COD order Tk 5,000 | Placed |
| T6 | Bazar order paid | `ESCROW` +total, seller payable unchanged |
| T7 | Seller tries to mark delivered | Refused |
| T8 | Buyer confirms delivery | Escrow −total; seller, fee, delivery credited; debits = credits |
| T9 | Skip a state (paid → delivered) | Refused |
| T10 | Refund a Store MFS order | Reversal posts, status `refunded`, audit line |
| T11 | Tamper the total in the checkout form | Ignored: server recomputes from the DB |
| T12 | Pay a Store order from the HatPay wallet | `W-<buyer>` −total, `SHOP-REV` / `SHOP-DLV` credited, `MFS-CLR` unchanged, order `paid` |
| T13 | HatPay with less balance than the total | Placing refused (`422`); at payment `failed`, nothing posts, order still `pending_payment` |
| T14 | Five HatPay attempts, then a sixth (or an MFS capture) | Held, `checkout_velocity`; wallet unchanged until released |
| T15 | Refund a HatPay order | Money back to `W-<buyer>`, not `MFS-CLR`; stock returned |
| T16 | Pay an MFS or COD order through the HatPay route | Refused (`409 not_hatpay`) |
