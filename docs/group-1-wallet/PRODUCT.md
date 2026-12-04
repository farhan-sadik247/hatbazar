# Product brief: HatPay

Owner: product and compliance lead (TBD). This file becomes pages 1–2 of the project PDF.

## The user

**Rokeya, 27, a sewing operator at a garment factory in Gazipur.** She is paid monthly and sends part of her wages to her mother in Rangpur. Today she queues at an agent shop near the factory gate and pays a fee she only learns about after the money has gone.

**The job she hires Hatbazar to do:** send money home in under a minute, knowing the exact fee before she confirms, and cash in or out at an agent near the factory.

## The product

A personal wallet, used on her phone as an installed web app:

| Must-have (from the brief) | What Rokeya can do |
|---|---|
| Register | Open a wallet with her mobile number and NID (mock e-KYC). Profile shows tier, city and a masked id only |
| Login | PIN on its own step, then a one-time code |
| Cash-in | Give her wallet id to an agent and hand over cash; the agent credits her wallet |
| Send money | Pay any wallet id; fee and total shown before the PIN; result shows a transaction id |
| Merchant pay | Pay a shop by its code or QR |
| Cash-out | Withdraw cash at an agent; fee shown before confirming; balance can never go below zero |
| History | Every transaction with type, amount, fee, time and id |

Also built: agent desk (cash-in, float), ops desk (holds, trial balance, audit log, KYC view, export, dashboard preview).

Out of scope: cards, bank transfer, bill pay, loans, real SMS.

## Brand

- Name: **Hatbazar** (হাটবাজার), "the market". Product name on screens: **HatPay**, a Hatbazar product (the wallet; Group 2's shop payments are HatPay QR).
- Colours: neel `#2B3BAA` and haldi `#F2B10B` on paper `#F1F2F6`. Type: Anek Bangla. See `../DESIGN.md`.
- Not bKash, Nagad or Rocket: no pink, no orange, no copied layouts or icons. Every screen carries a "Test money" pill.

## Stack: what we build, what we call

| Layer | Built or called |
|---|---|
| Website + installable wallet | Built: Next.js (TypeScript, Tailwind) |
| Server, rules, fees | Built: a JSON API (Next.js Route Handlers under `/api/v1`), logic in `backend/lib/wallet/` |
| Database | Built: Supabase Postgres; double-entry ledger, append-only audit log, separate `kyc` schema (the KYC vault) |
| Payment service | Called: our own mock MFS service (`backend/lib/core/mock-mfs.ts`), returns a reference and the amount, which must equal the quote |
| Export and dashboard | CSV → Google Sheets → Looker Studio |

## Licence partner

To go live, HatPay needs **a licensed MFS issuer** (a bank-led mobile financial services provider authorised by Bangladesh Bank) that holds customer e-money balances and the agent network's float. Hatbazar would operate the app and agent programme under that issuer. The prototype holds no real funds: all balances are test money in our own database.

## Fees the customer sees before confirming

> Send limits (D2) and fees (D1) are decided.

| Product | Fee | Who pays |
|---|---|---|
| Send money | Tk 5 flat | Sender |
| Cash-in at an agent | Free | — |
| Cash-out at an agent | 1% of the amount, minimum Tk 10 | Customer |
| Pay a shop | Free | — |

| Limit | Value |
|---|---|
| Daily send limit, full tier | Tk 25,000 |
| Daily send limit, basic tier (partial e-KYC match) | Tk 5,000 |
| Monthly send limit, every tier | Tk 3,00,000 |
| Balance | Never below Tk 0 |

## Unit economics (show the arithmetic)

Agent commission is paid by Hatbazar to the agent on each cash-out: **0.4% of the amount (decided, D9).**

| Transaction | Fee income | Cost | Contribution |
|---|---|---|---|
| Cash-out Tk 2,000 | 1% = Tk 20 | Agent commission 0.4% = Tk 8 | **Tk 12** |
| Send Tk 500 | Tk 5 | None in the prototype | **Tk 5** |
| Cash-in Tk 2,000 | Tk 0 | Agent commission on cash-in: TBD (0 in the prototype) | **Tk 0** |

One line for the brief: *Cash-out Tk 2,000 earns a Tk 20 fee; after the Tk 8 agent commission, Hatbazar keeps Tk 12 per transaction.*

## Success measures

- Payment success rate above 90% (dashboard KPI).
- Fee revenue per day by product.
- Holds by rule stay a small share of attempts; any rule with many genuine holds is reviewed in the memo.
