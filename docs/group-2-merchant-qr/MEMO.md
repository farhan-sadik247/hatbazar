# Decision memo and automated rule: Hatbazar Pay by QR

Owner: data and analytics lead. One page in the project PDF.

## Template

**To:** ITS 501 instructors · **From:** Group 2, Hatbazar Pay by QR · **Date:** TBD

### The decision (one sentence)
_Example shape:_ "Lower the settlement fee from 1% to 0.75% for shops that settle every day."

### The number
_"Dashboard view 4: settlement fees were Tk ___ over ___ days from ___ shops; shops that skipped settlement on ___% of days held an average of Tk ___ unsettled."_

### What changes
_"`lib/config.ts`: settlement percent 1 → 0.75 when the shop settled the previous day."_

### What we expect from the next 300 rows
_"Daily settlement share rises from ___% to above 90%; settlement fee revenue falls by no more than 15%."_

### The automated rule
- **Name:** `velocity` (or a new rule, e.g. `small_qr_velocity`, if the memo changes it)
- **Condition:** 5+ payment attempts by one wallet in 10 minutes → hold the next
- **One exported row:** `G6TS2PKM, 2026-11-17T18:10:00+06:00, merchant, Chattogram, qr, mfs, merchant_pay, 40, 0, held, velocity, M-01911000002`
- **Matching audit line:** `hold_placed · 01711000002 · velocity · 6 payment attempts in the last 10 minutes`
- **What a human does when the count moves:** _"If velocity holds at one shop exceed ___ a week, ops reviews that shop's customers for a shared pattern before releasing."_

## Ideas the data may support

- Settlement fee level or a daily-settlement discount.
- Velocity threshold for QR payments under Tk 100.
- Which city to sign up the next shops in (QR takings by city).
