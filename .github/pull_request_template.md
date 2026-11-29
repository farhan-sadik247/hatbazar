## What this changes

Area: `core` / `g1` / `g2` / `g3` / `g4` / `docs`

## Checklist (see docs/CONVENTIONS.md)

- [ ] No fee, total or balance computed in the browser
- [ ] Ledger written only via post_transaction(); debits = credits in tests
- [ ] No plain PIN / OTP / NID stored, logged or exported
- [ ] Fee and total shown before the PIN step (if this touches a payment)
- [ ] Holds name their rule and write hold_placed
- [ ] Only invented test data
- [ ] Matches docs/DESIGN.md; works at 375 px
- [ ] Stays inside my group's folders, or a core reviewer is requested
- [ ] Docs updated
