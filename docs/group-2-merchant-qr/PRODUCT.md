# Product brief: HatPay QR

Owner: product and compliance lead (TBD). Pages 1–2 of the project PDF.

## The user

**Jamal, 41, runs Tong Cha Corner, a tea stall in Mirpur 10, Dhaka.** He sells 300 cups a day at Tk 10–20. Customers increasingly have no change; he loses sales and spends the evening counting coins.

**The job he hires Hatbazar to do:** let customers pay by scanning a QR on the counter with no fee for them, see every payment the moment it lands, and have the day's takings settled every evening without visiting an agent.

The customer side is the same personal wallet as Group 1: register, sign in, cash in, send, pay a shop, cash out, history.

## The product

| Must-have | What happens |
|---|---|
| Wallet must-haves | Everything in the Group 1 list (register with mock e-KYC, PIN + code, cash-in, send, merchant pay, cash-out, history) |
| Merchant sign-in | Shop owner signs in with PIN + code like any user; lands on the takings screen |
| QR or merchant code | Screen shows a QR that opens the pay screen with the shop filled in, and the code `M-01911000001` to type |
| Today's takings | Live list and total of today's payments |
| Settlement | End-of-day run posts one balanced entry from unsettled takings to the settled balance, minus the settlement fee |

Also built: agent desk (cash-in), ops desk (holds, trial balance, audit log, KYC, export, settlement for all shops, dashboard).

Out of scope: printed QR stickers, refunds by the shop, Bangla QR interoperability (named in the brief's course map but not required).

## Brand

Hatbazar (হাটবাজার). Product name: HatPay QR. Design per `../DESIGN.md`. The QR card uses ink on white only; no live-provider frame or colours.

## Stack

| Layer | Built or called |
|---|---|
| Website, installable wallet, merchant counter screen | Built: Next.js |
| Server, rules, fees, settlement | Built: a JSON API (Next.js Route Handlers under `/api/v1/merchant`), logic in `backend/lib/merchant/`, plus the 21:30 settlement job (`/api/cron/settle`, Vercel Cron) and a "Settle now" button |
| Database | Built: Supabase Postgres, double-entry ledger, append-only audit log, `kyc` schema (the KYC vault) |
| Payment service | Called: our mock MFS service (`backend/lib/core/mock-mfs.ts`), the same one Group 1's payments use |
| Export and dashboard | CSV → Google Sheets → Looker Studio |

## Licence partner

To go live: **a licensed MFS issuer** that holds customer and merchant e-money, **or a payment service provider (PSP)** licensed by Bangladesh Bank that acquires the merchant (signs the shop up, carries its risk) and settles its takings each day. Hatbazar would run the app and merchant onboarding under that partner. The prototype holds no real funds.

## Fees the customer and the shop see

> Settlement fee (D3) and wallet fees (D1) are decided.

| Product | Fee | Who pays | Shown where |
|---|---|---|---|
| Pay a shop by QR | Free | — | Customer confirm screen ("Fee: Free") |
| End-of-day settlement | 1% of takings | Shop | Settlement screen, before "Settle now" |
| Send money | Tk 5 flat | Sender | Confirm screen |
| Cash-out | 1%, min Tk 10 | Customer | Confirm screen |
| Cash-in | Free | — | — |

## Unit economics

| Item | Value |
|---|---|
| Average shop takings per day | Tk 3,460 (seed data, check against the export) |
| Settlement fee 1% | Tk 35 |
| Cost: settlement processing by the partner, 0.3% (proposed) | Tk 10 |
| **Contribution per shop per day** | **Tk 25** |

One line: *A tea stall settling Tk 3,460 pays Tk 35; after Tk 10 partner cost Hatbazar keeps Tk 25 per shop per day.*

## Success measures

- Merchant-pay success rate above 95%.
- Share of shops settling every day.
- Velocity holds at shops: most should be rare; a busy stall tripping the rule daily is a memo topic.
