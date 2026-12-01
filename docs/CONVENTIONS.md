# Conventions

How every Hatbazar group writes, names, reviews and ships code in the one shared repository, so anyone can review anyone.

## Language and tooling

- TypeScript everywhere (`strict: true`). No `any` in code that touches money.
- Node.js 22 or newer and **npm** (commit `package-lock.json`; do not use pnpm or yarn).
- Format with Prettier, lint with ESLint (Next.js config). CI runs both on every pull request.

## Naming

| Thing | Style | Example |
|---|---|---|
| Files and folders | kebab-case | `send-money/page.tsx`, `post-transaction.sql` |
| React components | PascalCase | `FeeBox`, `LedgerSlip` |
| Functions, variables | camelCase | `quoteFee`, `walletBalance` |
| Database tables, columns | snake_case, plural tables | `ledger_entries.txn_id` |
| Audit actions | snake_case, `noun_verb` past tense | `send_posted`, `hold_placed`, `login_ok` |
| Rule names | snake_case, exactly as in the brief | `daily_send_limit`, `velocity` |
| Ledger account codes | `PREFIX-` + wallet id or name | `W-01711000001`, `SYS-FEE`, `ESCROW` |

## Money, time and ids

- **Money is integer taka.** Column type `integer`, TypeScript type `number`, validated as a whole number ≥ 1.
- **Show money with lakh grouping:** `Tk 1,25,000` via `n.toLocaleString('en-IN')`. A refund or outgoing amount shows a minus sign `−Tk 505`.
- **Store time as `timestamptz`.** Show and export in Bangladesh time, ISO 8601 with `+06:00`, e.g. `2026-11-29T10:02:00+06:00`.
- **Transaction ids:** 8 characters from `A–Z` and `2–9`, without `0 O 1 I` (e.g. `9KX2A7QP`). Generated on the server.
- **Order numbers** (Store and Bazar) start at `50001`.
- **Wallet ids** are 11-digit mobile-style numbers. Test ranges: customers `01711000NNN`, agents `01811000NNN`, merchants `01911000NNN`, sellers `01611000NNN`, ops desk `01511000001`.

## Where code goes

| Kind of code | Location | Rule |
|---|---|---|
| Pages and layouts | `app/` | Server components by default; `'use client'` only for interaction |
| Money, rules, fees | `backend/lib/` | Imports `server-only`; never imported by a client component |
| Database changes | `backend/supabase/migrations/` | One SQL file per change, never edit an applied migration |
| Seed and export scripts | `backend/scripts/` | Use the same `backend/lib/` functions as the app |
| Tests | `backend/tests/` | Vitest; Playwright for end-to-end |

## Git

Branches, pull requests, code owners and merging into the one website are in [`WORKFLOW.md`](WORKFLOW.md). In short:

- `main` is always deployable and protected. Nobody pushes to it directly.
- Branch names start with the area: `core/…`, `g1/…`, `g2/…`, `g3/…`, `g4/…`, `docs/…`.
- Commit messages: imperative, under 72 characters, prefixed with the area: `g1: Add velocity rule with audit line`.
- Small pull requests (under ~400 changed lines), reviewed by the area's code owner; squash-merge.
- Never commit `.env*`, Supabase keys, or exports with anything but test data.

## Definition of done

A feature is done when all of these are true:

- [ ] It works at 375 px wide (phone) and on a laptop.
- [ ] It matches `frontend/design/hatbazar-ui-design.html` and `DESIGN.md` (tokens, copy, states).
- [ ] Every money movement goes through `post_transaction()` and balances.
- [ ] Every attempt and outcome writes an audit line; holds name their rule.
- [ ] Errors are shown next to the field, in plain words, and the form keeps the user's input.
- [ ] Anything touching money or a rule has a test.
- [ ] The relevant doc (`DATA_MODEL`, `API`, `CONTROLS`, `DATA_DICTIONARY`) is updated.

## Pull request checklist (paste into every PR description)

```
- [ ] No fee, total or balance computed in the browser
- [ ] Ledger written only via post_transaction(); debits = credits in tests
- [ ] No plain PIN / OTP / NID stored, logged or exported
- [ ] Fee and total shown before the PIN step (if this touches a payment)
- [ ] Holds name their rule and write hold_placed
- [ ] Only invented test data
- [ ] Matches DESIGN.md; works at 375 px
- [ ] Docs updated
```

## Environment variables

| Name | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | client + server | e.g. `https://hatbazar-g1.vercel.app` |
| `SUPABASE_URL` | server only | |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | Never `NEXT_PUBLIC_`, never in a client file |
| `SESSION_SECRET` | server only | 32+ random characters, for `iron-session` |

Keep a `.env.example` with the names and no values.

## Tests every group must have

- Fee calculation for each product (`quote` returns amount, fee, total).
- Each of the three fraud rules fires at its threshold and not one below.
- A posting where debits ≠ credits is refused; a posting that would take a wallet below zero is refused.
- Login: wrong PIN refused, code expires, code works once only.
- Group 3 + 4: amount mismatch leaves the order unpaid; escrow releases only on delivered.
