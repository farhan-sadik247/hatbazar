# Product briefs: Hatbazar Store (G3) and Hatbazar Bazar (G4)

Two briefs in one file because the codebase is shared. Each group lifts its own half into its PDF (pages 1–2). Owners: the two product leads (TBD).

---

## Part A — Hatbazar Store (Group 3)

### The user
**Tasnim, 26, an accounts officer in Dhanmondi, Dhaka.** She buys pantry staples online after work. She will pay by mobile wallet when she trusts the shop, and chooses cash on delivery when she does not.

**The job:** order everyday goods in a few taps, see the full price including delivery before paying, and pay by MFS, from her HatPay wallet, or in cash at the door.

### The product
| Must-have | What happens |
|---|---|
| Catalogue | Search and open a product; price and delivery fee are data, not text in a button |
| Cart | Change quantity; total recomputed on the server |
| Checkout | MFS, HatPay wallet or cash on delivery; items, delivery fee, COD charge and total shown before paying (HatPay: also the balance before and after) |
| Pay | Mock MFS page returns a payment id; server checks id **and** amount before the order becomes paid. HatPay: the buyer's PIN, then the total comes straight from their wallet (decided 2026-12-02, see `../PLAN.md` D10) |
| States | Paid → Packed → Out for delivery → Delivered, in that order (COD: Placed → … → Delivered) |
| Refund | Reversing ledger entry, audit line, new status `refunded` |
| Admin | Ops desk opens any order: status, amount, method, transaction id, audit trail |

### Licence partner
**The MFS provider the checkout calls** (to collect wallet payments for the shop), and **a licensed payment system operator (PSO)** if the shop also takes cards. The prototype calls only our mock. Paying from HatPay needs no outside partner beyond HatPay's own e-money licence, since the money moves between accounts Hatbazar already keeps.

### Fees (decided, D4, 2026-11-30)
| Item | Value | Shown |
|---|---|---|
| Delivery, Dhaka | Tk 60 | Product page and checkout |
| Delivery, other cities | Tk 120 | Checkout |
| Cash-on-delivery handling | Tk 20 | Checkout, when COD is chosen |
| MFS payment | Free to the shopper | Checkout |
| HatPay wallet payment | Free to the shopper | Checkout |

### Unit economics
| Line | Tk |
|---|---|
| Average basket (seed) | 1,330 |
| Gross margin on goods, 18% (proposed) | 239 |
| + Delivery fee charged (Dhaka) | 60 |
| − Courier cost (proposed) | 70 |
| − MFS collection cost 1.5% of total (proposed) | 21 |
| **Contribution per order** | **208** |

One line: *A Tk 1,330 Dhaka order earns Tk 239 margin plus Tk 60 delivery; after Tk 70 courier and Tk 21 MFS cost, Tk 208 per order.*

---

## Part B — Hatbazar Bazar (Group 4)

### The users
**Buyer: Sadia, 31, in Uttara, Dhaka**, buying a handloom saree from a weaver she has never met.
**Seller: Tangail Taant Ghar**, a family weaving workshop in Tangail that cannot afford its own website and fears not being paid.

**The job:** the buyer pays without the risk of never receiving the saree; the seller ships without the risk of never being paid. Escrow does both.

### The product
Everything in Part A (catalogue, cart, checkout with MFS, HatPay or COD, server-validated pay, states, refund, admin), plus:

| Must-have | What happens |
|---|---|
| Seller accounts | A seller signs in with PIN + code |
| Listings | A seller lists a product: name, price, stock, category |
| Held funds | Seller sees paid-but-undelivered money as **held in escrow** |
| Release after delivery | Escrow releases to the seller only when the order is delivered (buyer confirms, or ops confirms) |

One Bazar order comes from one seller (the bag cannot mix sellers).

### Licence partner
**An institution allowed to hold buyer funds until delivery** (a bank or licensed escrow/PSO arrangement holding the escrow account), **plus the MFS or PSO that collects** the buyer's payment.

### Fees (decided, D5, 2026-11-30)
| Item | Value | Paid by | Shown |
|---|---|---|---|
| Platform commission | 5% of item subtotal | Seller (deducted at release) | Seller desk; product page states "Hatbazar keeps 5% of the item price from the seller" |
| Delivery | Dhaka Tk 60, elsewhere Tk 120 | Buyer | Checkout |
| COD handling | Tk 20 | Buyer | Checkout |

### Unit economics
| Line | Tk |
|---|---|
| Order: saree Tk 3,000 + delivery Tk 120 | 3,120 |
| Commission 5% of 3,000 | 150 |
| + Delivery charged | 120 |
| − Courier cost (proposed) | 100 |
| − MFS collection 1.5% of 3,120 | 47 |
| **Contribution per order** | **123** |

---

## Shared: brand and stack

- Brand: **Hatbazar** (হাটবাজার); "Hatbazar Store" and "Hatbazar Bazar". Design per `../DESIGN.md`. Products have no photos: each gets a Bangla stall-sign tile (চা, মধু, শাড়ি).
- Stack: Next.js + Supabase (see `../STACK.md`); payment service is our mock **Test MFS** (`/api/mock-mfs`) with a test switch. SSLCommerz sandbox is an optional extra, not the baseline.
