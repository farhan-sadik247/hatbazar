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
| `checkout_velocity` | 5 or more payment attempts by one account in 10 minutes → the next is held | **Hold.** Order `held`; entries stored; buyer not charged | `hold_placed`, rule `checkout_velocity` |
| `high_cod` | A cash-on-delivery order total above Tk 5,000 | **Hold** until the ops desk releases it | `hold_placed`, rule `high_cod` |

**Who may release a `high_cod` hold:** only the ops desk (`admin`). Sellers and shoppers cannot. Release → `placed`; reject → `cancelled` and stock returned.

Also enforced (not counted as one of the three rules, but tested): the order is paid only on the server; escrow releases only on `delivered`; a seller cannot mark their own order delivered.

## 3. Audit log

Insert-only (database triggers). Events: `order_created`, `payment_started`, `payment_returned`, `payment_validated`, `payment_failed`, `payment_rejected`, `order_paid`, `order_placed_cod`, `hold_placed`, `hold_released`, `hold_rejected`, `order_packed`, `order_out_for_delivery`, `order_delivered`, `cod_collected`, `escrow_released`, `order_refunded`, `order_cancelled`, `listing_added`, `export_written`, plus the login events.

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
| **Detect** | Sixth attempt trips the rule; shopper sees "Held for review, your wallet was not charged" | `payment_returned` |
| **Contain** | Order `held`, entries stored, nothing posts | **`hold_placed`** |
| **Eradicate** | Ops reads the attempts: many declines then success can mean card/wallet testing. Reject and contact the shopper | `hold_rejected` |
| **Recover** | If genuine (shopper kept mistyping the PIN): release → order paid | `hold_released`, `order_paid` |
| **Lessons** | If most holds are released, count only declined attempts, or raise the limit | — |

### Group 4: `high_cod`
Reproduce: buy a cane armchair (Tk 6,500) cash on delivery.

| Step | What happens | Audit |
|---|---|---|
| **Detect** | Checkout sees a COD basket above Tk 5,000 | `order_created` |
| **Contain** | Order `held`; seller does not see it to pack | **`hold_placed`** |
| **Eradicate** | Ops calls the buyer (test: checks order history and city). Fake or unreachable → reject | `hold_rejected`, `order_cancelled` |
| **Recover** | Confirmed → release; order `placed`; seller packs | `hold_released` |
| **Lessons** | If most high-COD orders are genuine and delivered, raise the limit for repeat buyers (memo topic) | — |

## 5. Test cases

| # | Test | Expected |
|---|---|---|
| T1 | Pay with test switch "Return Tk 100 less" | `failed`, `amount_mismatch`, order unpaid, no ledger lines |
| T2 | Close the browser on Hatbazar Pay after approving | Order still `pending_payment` until `/orders/return` runs on the server |
| T3 | Six payment attempts in 10 minutes | Sixth held, `hold_placed` |
| T4 | COD order Tk 5,001 | Held, `high_cod` |
| T5 | COD order Tk 5,000 | Placed |
| T6 | Bazar order paid | `ESCROW` +total, seller payable unchanged |
| T7 | Seller tries to mark delivered | Refused |
| T8 | Buyer confirms delivery | Escrow −total; seller, fee, delivery credited; debits = credits |
| T9 | Skip a state (paid → delivered) | Refused |
| T10 | Refund a Store MFS order | Reversal posts, status `refunded`, audit line |
| T11 | Tamper the total in the checkout form | Ignored: server recomputes from the DB |
