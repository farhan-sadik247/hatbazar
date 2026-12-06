# Order states

Owner: back end (G3) and seller-side developer (G4). The brief: "Status follows the real order states, in order." The server refuses any jump or step backwards.

## States

| State | Meaning | Money |
|---|---|---|
| `pending_payment` | MFS or HatPay order created; no successful payment yet | Nothing posted |
| `placed` | COD order confirmed; pay on delivery | Nothing posted |
| `held` | Held by a rule (`checkout_velocity` or `high_cod`) until the ops desk acts | Nothing posted (MFS / HatPay entries stored, posted only on release) |
| `paid` | Server validated the payment id and amount | Store: revenue posted. Bazar: money in escrow |
| `packed` | Packed for dispatch | — |
| `out_for_delivery` | Handed to the courier | — |
| `delivered` | Buyer has it | COD: cash posted. Bazar MFS: escrow released |
| `refunded` | Money returned to the buyer | Reversal posted |
| `cancelled` | Stopped before any money moved | — |

## Allowed moves

```
MFS / HatPay:  pending_payment ──(server validates)──▶ paid ──▶ packed ──▶ out_for_delivery ──▶ delivered
            │                                   │          │              │                │
            └──(checkout_velocity)──▶ held ─────┘(release) └──────────────┴──(refund)──────▶ refunded
COD:  placed ──▶ packed ──▶ out_for_delivery ──▶ delivered ──(refund)──▶ refunded
        └──(high_cod)──▶ held ──(release)──▶ placed
Any state before money moved ──(cancel / reject hold)──▶ cancelled
```

## Who may make each move

| Move | Store (G3) | Bazar (G4) |
|---|---|---|
| `pending_payment` → `paid` | Server only, after validation | Server only, after validation |
| → `packed` | Ops desk | The order's seller (or ops) |
| → `out_for_delivery` | Ops desk | The order's seller (or ops) |
| → `delivered` | Ops desk | **The buyer ("I received it") or ops** — never the seller |
| `held` → `paid` / `placed` (release) | Ops desk | Ops desk |
| `held` → `cancelled` (reject) | Ops desk | Ops desk |
| → `refunded` / `cancelled` | Ops desk | Ops desk |

The seller cannot mark their own order delivered: that would let them release escrow to themselves.

## What each move writes

| Move | Audit event | Ledger |
|---|---|---|
| order placed (any method) | `order_placed` | — |
| MFS: Test MFS declined, checked at capture | `payment_failed` | — (a failed `checkout` row) |
| MFS: validated at capture | `payment_validated`, `order_paid` | Store revenue or escrow in |
| MFS: amount differs | `payment_rejected` (rule `amount_mismatch`) | — (a failed `checkout` row) |
| HatPay: PIN accepted | `checkout_attempt`, then `checkout_posted` + `order_paid`, or `checkout_refused` (not enough balance) | Store revenue or escrow in, from `W-<buyer>` |
| hold | `hold_placed` (rule `checkout_velocity` or `high_cod`) | Entries stored, not posted |
| hold decided by ops | `hold_released` or `hold_rejected` (then `order_cancelled`) | Release posts the stored entries |
| packed / out | `order_packed`, `order_out_for_delivery` | — |
| delivered | `order_delivered` | Posts a `cod_collected` or `escrow_release` transaction (Store MFS / HatPay: nothing more) |
| refund | `order_refunded` | Reversal (`refund` transaction) |
| cancel | `order_cancelled` | — |

Every move also inserts an `order_events` row (status, time, actor) used by the status track on the order page.
