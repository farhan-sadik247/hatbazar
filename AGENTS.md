# Rules for anyone writing Hatbazar code

This file is for every teammate and for any AI coding assistant (Claude Code, Copilot, Cursor and so on) working in the one Hatbazar repository. Claude Code also reads `CLAUDE.md`, which points here.

## Read before writing code

- `docs/DESIGN.md` for how screens look and read.
- `docs/CONVENTIONS.md` for naming, money and git.
- `docs/STACK.md` for how auth, the ledger and the audit log work.
- `docs/WORKFLOW.md` for which folders your group owns and how to branch.
- Your group's `docs/group-*/DATA_MODEL.md` and `CONTROLS.md`.

## Hard rules (never break these)

1. **Screens display, the server decides.** No fee, total, balance, limit or rule is computed in the browser. Client components may only show what the server returned. Pages (`app/(frontend)/`, `frontend/`) call the JSON API and never import from `backend/lib/`; backend code never imports from `frontend/`.
2. **Money moves only through `post_transaction()`**, the Postgres function described in `docs/STACK.md`. Never `insert` into `ledger_entries` from application code. Never `update` or `delete` a ledger or audit row.
3. **There is no balance column.** A balance is always `SUM(credit) - SUM(debit)` for the account.
4. **Money is an integer number of taka** (`integer` / `number`). No floats, no paisa, no strings.
5. **Every payment attempt writes audit lines**: the attempt, then the outcome (`*_posted`, `*_refused` or `hold_placed`). A hold always carries its rule name.
6. **Never store, log or export a plain PIN, one-time code or full NID.** PINs are salted `scrypt` hashes, codes are SHA-256 hashes deleted on use, and the NID becomes a fingerprint in the `kyc` schema (the KYC vault).
7. **The `SUPABASE_SERVICE_ROLE_KEY` stays on the server.** Never import it into a client component, never prefix it with `NEXT_PUBLIC_`.
8. **The browser never talks to Supabase directly.** Row-level security is on and grants nothing to `anon` or `authenticated`.
9. **The fee and total appear on a confirm screen before the PIN step.** Do not merge the confirm and PIN screens.
10. **Use only invented names, numbers and NIDs.** Never paste real customer data into code, seeds, tests or prompts.
11. **Stay in your area.** Change only your group's folders (see `docs/WORKFLOW.md`). Core folders (`backend/lib/core`, `frontend/components/`, `backend/supabase/`) need a core review.
12. **Brand:** Hatbazar only (its products: HatPay, HatPay QR, Store, Bazar), with the tokens in `docs/DESIGN.md`. No bKash pink, Nagad orange or any live provider's mark or layout.

## When you change behaviour

- Update the matching document in the same pull request (`DATA_MODEL.md`, `API.md`, `CONTROLS.md` or `DATA_DICTIONARY.md`).
- Add or update a test for anything that touches money or a rule.
- If a value is marked `TBD` in the docs, do not pick your own. Ask the project manager.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
