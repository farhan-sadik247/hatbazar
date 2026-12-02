# Master plan

Owner: project manager. Update this file every week. It is the one place to see who owns what, what is due, and what is still undecided.

## 1. The groups

| Group | Product | Members | Docs and code area | Must also ship |
|---|---|---|---|---|
| 1 | Personal wallet | 5 | `docs/group-1-wallet`, `/wallet`, `/agent` | Register, PIN + code login, cash-in, send, merchant pay, cash-out, history |
| 2 | Merchant QR wallet | 5 | `docs/group-2-merchant-qr`, `/merchant` | Everything in Group 1, plus merchant sign-in, QR or code, today's takings, end-of-day settlement |
| 3 | Online Store with MFS checkout | 5 | `docs/group-3-4-store-bazar`, `/store` | Catalogue, cart, checkout (MFS + cash on delivery), server-validated pay, order states, refund, admin |
| 4 | Bazar: marketplace with escrow | 6 | `docs/group-3-4-store-bazar`, `/bazar`, `/seller` | Everything in Group 3, plus seller accounts, listings, held funds, release after delivery |

All four groups build **one website in one repository** (<https://github.com/farhan-sadik247/hatbazar>), each in its own area and on its own branches (see `WORKFLOW.md`). The brief still marks four **separate products**, so each group keeps its own demo transaction, dashboard filter (`product_line`), memo, PDF and defence.

A **core team** (the four back-end leads, chaired by the PM) owns the shared parts: sign-in, ledger, audit log, ops desk, export, design components.

## 2. Owners

Fill in names before the proposal checkpoint. One name per cell; Group 4 adds a seller-side developer.

| Role | Owns | Group 1 | Group 2 | Group 3 | Group 4 |
|---|---|---|---|---|---|
| Product and compliance | `PRODUCT.md`, fees, licence partner, project PDF | TBD | TBD | TBD | TBD |
| Front end | Screens from `frontend/design/`, `ARCHITECTURE.md` screen map | TBD | TBD | TBD | TBD |
| Back end and payments | `DATA_MODEL.md`, `API.md`, `STACK` setup, README | TBD | TBD | TBD | TBD |
| Risk and QA | `CONTROLS.md`, rule tests, playbook | TBD | TBD | TBD | TBD |
| Data and analytics | Seed script, export, `DATA_DICTIONARY.md`, Looker Studio, `MEMO.md` | TBD | TBD | TBD | TBD |
| Seller-side developer | Seller accounts, listings, escrow release, `SELLER.md` | — | — | — | TBD |

A role is an owner, not a wall. Everyone tests, and in the defence everyone explains the money flow.

## 3. Build order (the brief's six steps)

| Step | What "done" means | G1 | G2 | G3 + G4 |
|---|---|---|---|---|
| 1. Agree the data | `PRODUCT.md` and `DATA_MODEL.md` approved by the PM; export columns fixed | | | |
| 2. One transaction end to end | One payment hits server, mock MFS, ledger, audit log and one export row | Send money | QR merchant pay | Store order paid by MFS |
| 3. The other must-haves | Every feature in the group's must-have list works | Cash-in, cash-out, register, history | + takings, settlement | + COD, states, refund, admin; G4 seller + escrow |
| 4. Controls | Three rules, audit log, one hold reproduced on purpose | Wallet rules | Wallet rules | Shop rules |
| 5. Data and dashboard | Seed to 300+ rows, export, dictionary, six Looker views | | | |
| 6. Freeze and rehearse | Memo written; demo run once as a group | | | |

Tick a cell with the date it was done.

## 4. Checkpoints

| # | Checkpoint | Each group brings | Date |
|---|---|---|---|
| 1 | Proposal | One page: product, brand, stack, five owners by name, wireframes (use `frontend/design/`) | TBD (see #announcement) |
| 2 | Build check | Core flow running, 20 stored test transactions | TBD |
| 3 | Final submission | Prototype, repository, export, dashboard, project PDF | TBD |
| 4 | Demo day | 10-minute live demo, 5-minute defence | TBD |

## 5. What goes into the 12-page project PDF

| Pages | Deliverable | Source document |
|---|---|---|
| 1–2 | Product brief | `PRODUCT.md` |
| 3–5 | Money flow and reconciliation | `DATA_MODEL.md` (one traced payment) + a reconciliation table |
| 6–8 | Controls | `CONTROLS.md` |
| 9–10 | Memo and AI rule | `MEMO.md` |
| 11–12 | Spare: architecture diagram or revision note | `ARCHITECTURE.md` |

## 6. Open decisions

Each row needs an owner and a date. Move it to *Decided* once settled, and update the docs that reference it.

| # | Decision | Proposed | Owner | Due |
|---|---|---|---|---|
| D7 | Confirm with instructors that four groups may share one repo and one core, as long as each group builds and defends its own product area | Ask in week 1; show `WORKFLOW.md` ownership table | PM | Week 1 |
| D8 | Who sits on the core team, and who chairs merges to `main` | Four back-end leads + PM | PM | Week 1 |

### Decided

| # | Decision | Date |
|---|---|---|
| — | Brand: Hatbazar (হাটবাজার), design per `frontend/design/hatbazar-ui-design.html` | |
| — | Stack: Next.js (App Router, TypeScript) + Supabase Postgres, one website that installs on a phone | |
| — | Login: PIN step, then a one-time code shown on screen (no SMS) | |
| — | One repository, one website, branches per group (`WORKFLOW.md`) | |
| D2 | Send limits: Tk 25,000 a day (basic tier Tk 5,000) and Tk 3,00,000 a calendar month | 2026-11-30 |
| D3 | Merchant settlement fee: 1% of the amount settled, rounded to the taka, paid by the shop (`backend/lib/merchant/fees.ts`) | 2026-11-30 |
| D4 | Delivery Tk 60 in Dhaka, Tk 120 elsewhere; cash-on-delivery charge Tk 20, paid by the buyer (`backend/lib/shop/fees.ts`) | 2026-11-30 |
| D5 | Bazar commission: 5% of the item total, from the seller's share, taken at release (`backend/lib/shop/fees.ts`) | 2026-11-30 |
| D1 | Wallet fees: send Tk 5 flat; cash-out 1%, minimum Tk 10; pay a shop and cash-in free (`backend/lib/wallet/fees.ts`) | 2026-11-30 |
| D6 (wallet) | Wallet rules: `velocity` holds the 6th payment attempt in 10 minutes; `cashout_after_cashin` holds a cash-out above Tk 5,000 on the day of a Tk 10,000+ cash-in from a new device; `amount_spike` holds Tk 5,000+ that is over 3× the wallet's 7-day average (3+ payments) (`backend/lib/wallet/rules.ts`) | 2026-11-30 |
| D9 | Agent commission: 0.4% of each cash-out, paid by Hatbazar to the agent (unit economics; not posted in the prototype ledger) | 2026-11-30 |
| D6 (shops) | Shop rules: `high_cod` holds a COD order above Tk 5,000; `checkout_velocity` holds the checkout after 5 payment attempts in 10 minutes; `amount_mismatch` refuses (`backend/lib/shop/rules.ts`) | 2026-11-30 |
| D10 | Store and Bazar checkout also take the buyer's own HatPay wallet (`method: hatpay`), confirmed with the HatPay PIN, free to the buyer. Debits `W-<buyer>` instead of `MFS-CLR`; refunds go back to the wallet. `checkout_velocity` counts Test MFS and HatPay attempts together; the wallet's own rules do not see shop checkouts (known gap). Reverses the earlier "shop works without a HatPay wallet" note in `REFERENCE.md` for this method only; MFS and COD are unchanged (`g3_hatpay_checkout.sql`) | 2026-12-02 |

## 7. Working rhythm

- **Twice a week, 15 minutes per group:** what moved, what is blocked, which TBD needs a decision.
- **Every pull request** is reviewed by one teammate against the checklist in `CONVENTIONS.md`.
- **Friday:** the PM checks each group's trial balance (debits = credits) and transaction count.

## 8. Risks

| Risk | What we do |
|---|---|
| Supabase free project pauses after a week idle | Open it before every checkpoint and the day before demo day |
| Network fails on demo day | The database is in the cloud, so the site always needs internet: bring a phone hotspot as backup, and run `npm run dev` on a laptop on the hotspot if the hosted site is unreachable |
| Screens drift from the design | Front-end owners review each other's PRs against `DESIGN.md` |
| Groups break each other's code on `main` | CODEOWNERS reviews, CI on every PR, preview deploys, branch protection (`WORKFLOW.md`) |
| Two groups edit the same migration or table | Migrations prefixed by area; core tables only via `core/` PRs |
| A rule silently holds without an audit line | Risk lead's tests assert the audit line for every rule |
| Real data slips into seeds or screenshots | Only invented names, `01X11000NNN` wallet ids and made-up NIDs |
