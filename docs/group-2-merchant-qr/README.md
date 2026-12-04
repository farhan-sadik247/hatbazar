# Group 2: HatPay QR

A merchant QR wallet on test money. Customers pay a shop by scanning its QR or typing its code; the shop sees the day's takings and settles them every evening. It lives inside the one Hatbazar website. Install, run and test accounts: the [root README](../../README.md).

The brief asks both wallet groups to ship every personal-wallet must-have. On the shared site, Group 2 uses the core and Group 1's wallet (register, login, cash-in, send, cash-out, history, and the customer's "Pay a shop" payment) and owns the shop's side: the QR or code, today's takings and settlement. In the defence, Group 2 must still be able to explain the whole wallet flow.

## What Group 2 owns in the repo

| Area | Path |
|---|---|
| Pay a shop: the customer's quote and PIN | Built by Group 1 (`/api/v1/payments`, `type: "merchant_pay"`); Group 2 uses it as is |
| Merchant counter screens: today, QR card, settle now, history, profile | `app/(frontend)/merchant/`, `frontend/components/merchant/` |
| Today's takings, the QR, settlement | `backend/lib/merchant/`, `app/(backend)/api/v1/merchant/`, `app/(backend)/api/cron/settle` |
| Migrations | `backend/supabase/migrations/*_g2_*.sql` |
| Seed scenarios (daily settlements, velocity bursts at shops) | `backend/scripts/seed/merchant.ts` |
| Tests | `backend/tests/merchant/` |
| Docs | `docs/group-2-merchant-qr/` |

Branches: `g2/<topic>` (e.g. `g2/settlement`). See [`WORKFLOW.md`](../WORKFLOW.md).

## Try it in five minutes

1. Sign in as merchant `01911000001`: see the QR, the code and today's takings.
2. In another browser, sign in as customer `01711000001`, Pay a shop → `M-01911000001`, Tk 120. The confirm screen shows "Fee: Free". Enter the PIN.
3. Back on the merchant: the payment appears in today's takings and in "Unsettled".
4. Press "Settle now": one balanced posting moves takings to the settled balance minus the settlement fee.
5. Pay the shop six times within ten minutes: the sixth is held with rule `velocity`; find it at `/ops/holds`.

## Documents

[PRODUCT.md](PRODUCT.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [DATA_MODEL.md](DATA_MODEL.md) · [API.md](API.md) · [CONTROLS.md](CONTROLS.md) · [DATA_DICTIONARY.md](DATA_DICTIONARY.md) · [DEMO.md](DEMO.md) · [MEMO.md](MEMO.md)
