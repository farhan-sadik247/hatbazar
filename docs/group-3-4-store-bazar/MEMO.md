# Decision memos and automated rules: Store (G3) and Bazar (G4)

Each group writes its own one-page memo from its own `product_line` in the export.

## Template

**To:** ITS 501 instructors · **From:** Group 3 (Hatbazar Store) / Group 4 (Hatbazar Bazar) · **Date:** TBD

### The decision (one sentence)
_Example shapes:_ "Hold COD baskets above Tk 4,000 instead of Tk 5,000." · "Charge Tk 40 COD handling outside Dhaka." · "Cut Bazar commission to 4% for Food sellers."

### The number
_"Dashboard view 2: COD success was ___% vs MFS ___% over ___ orders; COD orders above Tk 4,000 were refused or returned in ___ of ___ cases."_

### What changes
_"`backend/lib/shop/rules.ts`: `SHOP_LIMITS.high_cod.above` 5000 → 4000."_

### What we expect from the next 300 rows
_"High-COD holds rise from ___ to about ___; delivered share of COD orders rises above ___%."_

### The automated rule
- **Name:** e.g. `high_cod` (G4) or `amount_mismatch` (G3)
- **Condition:** e.g. cash-on-delivery total above Tk 5,000 → hold until ops releases
- **One exported row:**
  `Q2MZ6BNW, 2026-11-27T20:10:00+06:00, market, Dhaka, web, cod, checkout, 6640, 352, 120, held, high_cod, 50241, held`
- **Matching audit line:** `hold_placed · 01711000011 · order 50241 · high_cod · cash-on-delivery basket Tk 6,640 is above Tk 5,000`
- **What a human does when the count moves:** _"If high-COD holds exceed ___ a week, ops calls buyers within 2 hours; if over 80% are genuine, raise the limit for buyers with a delivered order."_

## Ideas the data may support

- **G3:** COD charge by city; push MFS with a small discount; delivery fee vs courier cost by city.
- **G4:** commission by category; escrow time (paid → delivered) by seller; `high_cod` threshold for furniture.
