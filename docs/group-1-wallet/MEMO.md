# Decision memo and automated rule: Hatbazar Wallet

Owner: data and analytics lead. One page, inside the project PDF (pages 9–10). Write it only from the group's own export.

## Template

**To:** ITS 501 instructors · **From:** Group 1, Hatbazar Wallet · **Date:** TBD

### The decision (one sentence)
_Example shape:_ "Raise the cash-out fee at agents in Dhaka from 1% to 1.25%, minimum Tk 10 unchanged."

### The number
Name the chart and the figure: _"Dashboard view 4, fee revenue by product: cash-out earned Tk ___ from ___ transactions between ___ and ___, ___% of all fee revenue, while agent commission at 0.4% cost Tk ___."_

### What changes
The exact row in the fee table, limit or rule, before → after. _"`lib/config.ts`: cash_out percent 1 → 1.25."_

### What we expect from the next 300 rows
A testable prediction: _"Cash-out count falls by no more than 10%; fee revenue from cash-out rises by about 20%."_

### The automated rule
- **Name:** e.g. `velocity`
- **Condition:** e.g. 5 or more payment attempts by one wallet in 10 minutes → hold the next
- **One exported row it touched:**

  `txn_id, occurred_at, product_line, city, channel, method, txn_type, amount_tk, fee_tk, status, rule_name`
  `5WB67KSW, 2026-11-11T13:10:00+06:00, wallet, Dhaka, qr, mfs, merchant_pay, 40, 0, held, velocity`

- **The matching audit line:** `hold_placed · 01711000007 · 2026-11-11T13:10 · velocity · 6 payment attempts in the last 10 minutes`
- **What a human does when the count moves:** _"If weekly velocity holds rise above ___, the risk lead reviews released vs rejected; if more than half are released as genuine, raise the limit to 7 attempts."_

## Ideas the data may support

- Fee change on cash-out or send (fee revenue vs volume by city).
- Daily send limit for basic tier (refusals by `daily_send_limit` on basic wallets).
- Velocity threshold for small QR payments (holds released vs rejected).
- Agent coverage: cities with high cash-out volume but few agents.
