# Workflow: one repo, one website, four groups

Repository: <https://github.com/farhan-sadik247/hatbazar>. Owner: project manager.

Twenty-one people push to one codebase that deploys as one website. This file is how we avoid stepping on each other. For the actual git commands, see [`GIT_GUIDE.md`](GIT_GUIDE.md).

## 1. Who owns which part of the code

Backend lives in `app/(backend)/`, `backend/lib/`, `backend/supabase/`, `backend/scripts/`, `backend/tests/`; frontend in `app/(frontend)/` and `frontend/`. The brackets are Next.js route groups and are not part of any URL (see `STACK.md` §2).

| Area | Folders | Owner (reviews every PR there) |
|---|---|---|
| **Core** (shared by everyone) | `app/(frontend)/login`, `app/(frontend)/(site)`, `app/(frontend)/txn`, `app/(frontend)/ops`, `app/(backend)/api/mock-mfs`, `app/(backend)/api/v1/{auth,me,health,balance,history,txn,fees,ops,admin}`, `app/(backend)/export`, `app/layout.tsx`, `frontend/components/` (the shell files at its top level, plus `ui/`, `auth/`, `txn/`, `ops/`), `frontend/lib/`, `backend/lib/core/` (auth, ledger, audit, export, config loader), `backend/supabase/migrations/*_core_*`, `backend/scripts/seed/core.ts` | Core team: the four back-end leads + PM |
| **Group 1: Wallet** | `app/(frontend)/(wallet)`, `app/(frontend)/agent`, `frontend/components/wallet/`, `frontend/components/agent/`, `app/(backend)/api/v1/payments`, `backend/lib/wallet/`, `backend/supabase/migrations/*_g1_*`, `backend/scripts/seed/wallet.ts` | Group 1 |
| **Pay a shop: the paying side** | `backend/lib/wallet/` (`type: "merchant_pay"` in `/api/v1/payments/quote` and `/confirm`) | Group 1 (a Group 1 must-have; already built). Group 2 builds the shop's side on top of it |
| **Group 2: HatPay QR** | `app/(frontend)/merchant`, `frontend/components/merchant/`, `app/(backend)/api/v1/merchant`, `app/(backend)/api/cron`, `backend/lib/merchant/` (QR, today's takings, settlement), `*_g2_*`, `backend/scripts/seed/merchant.ts` | Group 2 |
| **Group 3: Store** | `app/(frontend)/store`, `backend/lib/shop/` (shared with G4), `*_g3_*`, `backend/scripts/seed/store.ts` | Group 3 |
| **Group 4: Bazar** | `app/(frontend)/bazar`, `app/(frontend)/seller`, `frontend/components/seller/`, `app/(backend)/api/v1/seller`, `backend/lib/bazar/` (escrow, listings), `*_g4_*`, `backend/scripts/seed/bazar.ts` | Group 4 |
| **Shop core** (G3 + G4) | `app/(frontend)/orders`, `app/(frontend)/mock-pay`, `frontend/components/shop/` (Store and Bazar screens, one component with `store: "shop" \| "market"`), `app/(backend)/api/v1/{catalogue,bag,checkout,orders}`, `backend/lib/shop/` | One reviewer from G3 **and** one from G4 |
| **Docs** | `docs/group-N-*/` | That group; `docs/*.md` (shared) → PM |

**Screens:** a group's components go in its own folder under `frontend/components/<area>/` (table above) and may import from the shared `frontend/components/ui/`, `frontend/lib/` and `frontend/components/section-nav.tsx`, never from another group's folder. Section tabs come from `frontend/lib/nav.ts` (`WALLET_NAV`, `AGENT_NAV`, `MERCHANT_NAV`, `STORE_NAV`, `BAZAR_NAV`, `ORDERS_NAV`, `SELLER_NAV`, `OPS_NAV`): that file is core, so changing a list there needs a core review. A change to a shared component goes in its own `core/` pull request, not inside a group's PR.

**For now the project manager (`@farhan-sadik247`) is the only code owner and the only person who can merge into `main`.** `.github/CODEOWNERS` contains:

```
* @farhan-sadik247
```

The area owners in the table above still review their area's pull requests (as a normal approving review) before the PM merges. If review load grows, the PM can later add per-area lines to `CODEOWNERS`, for example `/lib/wallet/ @g1-backend`.

## 2. Branches

```
main                      always deployable; production site deploys from here
├── core/<topic>          core/auth-otp, core/ledger-function, core/export
├── g1/<topic>            g1/send-money, g1/cash-out, g1/agent-desk
├── g2/<topic>            g2/merchant-qr, g2/settlement
├── g3/<topic>            g3/catalogue, g3/checkout-cod
├── g4/<topic>            g4/seller-desk, g4/escrow-release
└── docs/<topic>          docs/g1-controls
```

- Short-lived feature branches off `main`; merge back within a few days. No long-running group branches.
- Keep each branch inside your group's folders. Touching core or another group's folder → that owner must review.
- Rebase on `main` (or merge `main` in) before asking for review; resolve your own conflicts.

## 3. Pull requests

1. Open a draft PR early; title starts with the area: `g1: Add cash-out confirm screen`.
2. Paste the PR checklist from `CONVENTIONS.md`.
3. The `ci` check must pass (it runs `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; run them locally first).
4. Reviews: one approving review from the area owner (plus a core reviewer if `backend/lib/core`, `frontend/components/` or `backend/supabase/` changed), then the PM's code-owner review.
5. **Only the PM merges** (squash and merge) into `main`. Delete the branch.

Every merge to `main` deploys the live site (Vercel). Every PR gets its own preview URL: test there, not on the live site.

## 4. Protect `main` (Settings → Rules → Rulesets → `protect-main`)

- Target: default branch (`main`). Enforcement: Active.
- Bypass list: **Repository admin** only (the PM). Teammates are collaborators with **Write**, never Admin.
- Rules: Restrict updates · Restrict deletions · Block force pushes · Require a pull request (1 approval, review from Code Owners) · Require status check **`ci`** (from `.github/workflows/ci.yml`: type-check, lint, test, build).
- Result: nobody but the PM can push to or merge into `main`; everyone else works on branches and opens pull requests.

## 5. Database changes without collisions

- One shared Supabase cloud project for the site (no Docker). Teammates who want to experiment use their own free Supabase project.
- Migration file names: `YYYYMMDDHHMM_<area>_<what>.sql`, e.g. `202612031015_g2_merchants_table.sql`, `202612031100_core_post_transaction.sql`.
- Never edit a migration that is already on `main`; add a new one.
- Core tables (`users`, `accounts`, `transactions`, `ledger_entries`, `audit_log`, `kyc.*`) change only through a `core/` PR.
- Each group adds its own tables and ledger account kinds in its own migration. Shared vocabulary (account prefixes, `product_line` values, audit event names) is listed in `STACK.md`; add new names there in the same PR.
- The shared database is migrated (`npm run db:push`) only by the PM or core team, from `main`, never from a feature branch.

## 6. Shared seed, shared export

- `npm run seed -- --reset` (`backend/scripts/seed/index.ts`) wipes the data, creates the people and agents' float (`backend/scripts/seed/people.ts`), then collects every group's events (`backend/scripts/seed/wallet.ts`, `merchant.ts`, `store.ts`, `bazar.ts`; shop orders share `orders.ts`) and runs them all in time order through the real database functions. Each module owns its own scenarios (bursts that trip its rules). A group adds its module by exporting a function that returns events, like `walletEvents()`, and listing it in `index.ts`.
- One `transactions.csv` for the whole site; every row has `product_line` (`wallet`, `merchant`, `shop`, `market`). Each group's dashboard filters to its own line.

## 7. Releases and checkpoints

| When | What the PM does |
|---|---|
| Before each checkpoint | Freeze `main` 24 hours earlier: only fixes. Tag `checkpoint-2`, `final`, `demo-day` |
| Demo day | Deploy the `demo-day` tag; keep a phone hotspot and `npm run dev` on a laptop as backup (the database stays in the cloud) |
| Weekly | Check every group's trial balance and row count on the live ops desk |

## 8. Week-one set-up checklist (PM)

- [ ] Invite all 21 members to the repo with the **Write** role.
- [ ] Ruleset `protect-main` as above; test that a teammate's push to `main` is rejected.
- [ ] Create the Supabase project; share only the anon-less server keys through Vercel env settings (never in chat or the repo).
- [ ] Connect Vercel to the repo; production branch `main`; preview deploys on PRs.
- [ ] Core team ships, in this order: Next.js skeleton with design tokens → core migrations (`post_transaction`, audit, `kyc` vault, RLS) → login (PIN + code) → `LedgerSlip` and `/txn/[id]` → export route. Groups start their own areas once the skeleton is on `main`.
