# Seller side (Group 4)

Owner: Group 4's seller-side developer. This person also sits with the back-end role in the defence of the escrow-release posting.

## What a seller can do

| Screen | Purpose |
|---|---|
| Seller desk `/seller` (design B2) | Three numbers first: **Held in escrow**, **Cash on delivery due**, **Released to you** |
| Orders table | Own orders only: order, items, buyer's first name and city, method, "you receive" (subtotal − commission), status, next action |
| Next action | "Mark packed" (from `paid` or `placed`), "Hand to courier" (from `packed`). After that: "Waiting for the buyer" |
| Listings | Own products as stall-sign tiles; form to add one |

A seller never sees the buyer's phone number, NID or full address on the desk; the address is printed only on the packing slip view for that order.

## Numbers on the desk (all from the database)

| Number | Query |
|---|---|
| Held in escrow | Σ (subtotal − commission) over own Bazar **MFS** orders in `paid`, `packed`, `out_for_delivery` |
| Cash on delivery due | Σ (subtotal − commission) over own **COD** orders in `placed`, `packed`, `out_for_delivery` |
| Released to you | Ledger balance of `S-<wallet_id>` |

## Listing form

| Field | Rule |
|---|---|
| Product name | 3+ characters |
| Bangla tile word | Optional, up to 14 characters (e.g. শাড়ি); defaults to the name |
| Price | Whole taka ≥ 1 |
| In stock | Whole number ≥ 0 |
| Category | Clothing, Home, Food, Furniture |
| Sold by | piece, crate, jar, … |
| One line for buyers | Up to 120 characters |

Writes `listing_added` to the audit log. Price changes apply to new bags only; existing orders keep their `order_items.price`.

## Escrow release: what the seller must be able to explain

- Money enters `ESCROW` when the server validates the buyer's payment, not when the seller ships.
- The seller **cannot** mark an order delivered. Only the buyer ("I received it") or the ops desk can, and that move posts the release.
- Release posting for a Tk 4,800 saree with Tk 60 delivery: debit `ESCROW` 4,860 · credit seller 4,560, commission 240, delivery 60.
- If the buyer is refunded before delivery, the seller receives nothing; after delivery, the refund is taken back from the seller payable (ops only).

## Seed sellers

| Wallet id | Seller | City | Lines |
|---|---|---|---|
| 01611000001 | Tangail Taant Ghar | Dhaka | Cotton saree, half-silk saree, lungi |
| 01611000002 | Rangpur Shotoronji House | Rangpur | Rugs, runners, wall hangings |
| 01611000003 | Rajshahi Aam Bagan | Rajshahi | Mango crates, pickle |
| 01611000004 | Khulna Golpata Crafts | Khulna | Cane stool, cane armchair (Tk 6,500, triggers `high_cod`), hogla mat |
