# Seller side (Group 4)

Owner: Group 4's seller-side developer. This person also sits with the back-end role in the defence of the escrow-release posting.

## What a seller can do

| Screen | Purpose |
|---|---|
| Seller desk `/seller` (design B2) | Three numbers first: **Owed to you**, **Waiting in escrow**, **Cash on delivery to collect**; then order counts (to pack, to send, out for delivery, delivered) and listing counts |
| Orders `/seller/orders` | Own orders only: order, items, buyer's shortened name, delivery city and address, method, item total, commission, "your share" (item total − commission), buyer paid, status, next step |
| Next step | "Mark packed" (from `paid` or `placed`), "Hand to the courier" (from `packed`). After that: "Next: the buyer confirms delivery" (no button) |
| Listings `/seller/listings` | Own products as stall-sign tiles, including taken-down ones; add, edit, change stock (±), take down, put back |

A seller never sees the buyer's phone number or NID; the buyer's name is shortened ("Farzana A."). The delivery city and address come with each order so the seller can pack and send it.

## Numbers on the desk (all from the database)

All from `GET /api/v1/seller/desk` (`backend/lib/bazar/seller.ts`); the screen only shows them.

| Number | Field | Query |
|---|---|---|
| Owed to you | `money.owed_to_you` | Ledger balance of `S-<wallet_id>` (credited when a delivery releases escrow or the courier's cash) |
| Waiting in escrow | `money.waiting_in_escrow` (`orders`, `your_share`, `buyers_paid`) | Own **MFS and HatPay** orders in `paid`, `packed`, `out_for_delivery`: Σ (subtotal − commission), and Σ total |
| Cash on delivery to collect | `money.cod_to_collect` (`orders`, `your_share`) | Own **COD** orders in `placed`, `packed`, `out_for_delivery`: Σ (subtotal − commission) |

## Listing form

The server's rules (`backend/lib/core/schemas.ts`); the screen shows each error under its field.

| Field | API name | Rule |
|---|---|---|
| Product name | `name` | 3–80 characters |
| Bangla tile word | `bn` | Required, one word, 1–20 characters (e.g. শাড়ি) |
| One line for buyers | `blurb` | Optional, up to 200 characters |
| Category | `category` | Letters and spaces, 2–30 (e.g. Textiles) |
| Price | `price` | Whole taka, 1 – 10,00,000 |
| Sold by | `unit` | 1–20 characters (each, 5 kg, crate) |
| In stock (new listing) | `stock` | Whole number, 0–10,000 |
| Change stock (edit) | `add_stock` | ± whole number (−10,000 to 10,000, not 0); stock is never set directly and cannot go below 0 |

Writes `listing_added`, `listing_updated`, `listing_taken_down` or `listing_back_on_sale` to the audit log. A price change applies to new checkouts; placed orders keep their `order_items.price`.

## Escrow release: what the seller must be able to explain

- Money enters `ESCROW` when the server validates the buyer's payment (Test MFS capture or HatPay), not when the seller ships.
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
