# Reference notes: the instructor's demo build and the earlier prototype

Details collected from two places outside this repo, so the team can build from them without opening those folders:

| Source | Where | What it is |
|---|---|---|
| **Nodi** (instructor's reference build) | `../demowebsite/` (pages crawled from `https://103-132-96-162.sslip.io:8443`) | A finished Group 1 wallet: what the instructors expect to see |
| **Earlier Hatbazar prototype** | `../app/` (Node + Express + SQLite, not used any more) | Working logic for all four products, including Groups 2–4, to port into this repo |

Status marks in this file: ✅ already in this repo's backend · ⬜ still to build.

---

## Part 1 — What the instructor's build (Nodi) does

### 1.1 Fees (identical to ours)

| Product | Fee |
|---|---|
| Send money | Tk 5 flat |
| Cash-in at agent | Free |
| Cash-out at agent | 1% (minimum Tk 10) |
| Pay a merchant | Free |

"No hidden fee. The fee and the total appear on the confirm screen before the PIN step." ✅

### 1.2 Rules and thresholds

| Rule | Action | Condition | Ours |
|---|---|---|---|
| `daily_send_limit` | refuse | Sends above Tk 25,000 in one calendar day. Nothing posts | ✅ (+ basic tier Tk 5,000) |
| `velocity` | hold | More than 5 payment attempts from one wallet in 10 minutes: the next one is held | ✅ |
| `cashout_after_cashin` | hold | Cash-out above Tk 5,000 on the same day as a cash-in of Tk 10,000 or more, from a device first seen that day | ✅ |
| `amount_spike` | hold | **Memo rule.** A payment of Tk 5,000 or more that is over **3×** the wallet's **7-day average** (needs **3+ payments** in those 7 days) | ✅ (`g1_amount_spike.sql`; same numbers) |
| — | — | (ours only) `monthly_send_limit`: refuse sends above Tk 3,00,000 per calendar month | ✅ |

Their `/api/v1/fees` returns the thresholds as data:
```json
{"rules":{"amount_spike":{"floor_tk":5000,"multiple_of_7day_avg":3.0},
          "cashout_after_cashin":{"cashin_at_least_tk":10000,"cashout_above_tk":5000},
          "daily_send_limit":{"daily_total_tk":25000},
          "velocity":{"max_attempts":5,"window_minutes":10}}}
```
Their `amount_spike` audit detail reads: `Tk 5000 is 6.6x the 7-day average of Tk 760 over 5 payments`.

Their controls page also shows **"Fired so far"** counts per rule and status (e.g. `velocity held 6`, `velocity success 1` = a released hold). A released or rejected hold keeps its rule name. ✅ (ours keeps `rule_name` too)

### 1.3 Hold playbook (their wording)

- **Detect.** The rule fires on the server during the attempt. The customer sees "held for review" and the rule name.
- **Contain.** The server stores the row as held with no ledger entries and writes `hold_placed`. Balance unchanged.
- **Eradicate.** Ops opens the row, reads the audit lines and the device history. Reject (`hold_rejected`) if it looks wrong; if a device is compromised, the customer resets the PIN at an agent.
- **Recover.** If genuine, release: the stored entries post and `hold_released` is written. The customer sees the same transaction id turn to success.
- **Lessons.** The held count by rule feeds the dashboard. The memo revisits the threshold when that count moves.
- **Who may release:** the admin role (Ops Desk, wallet `01511000001`). Customers, agents and merchants cannot.

✅ Ours: `GET /api/v1/ops/holds`, `POST /ops/holds/:id/release|reject`, same audit names.

### 1.4 KYC vault boundary

Profiles and e-KYC results are in **different database files** (theirs: `nodi.db` and `kyc_vault.db`); only the ops KYC screen joins them.

| Store | Holds | Never holds |
|---|---|---|
| Profile (users) | name, city, tier, masked id, consent flag | full NID, NID image, PIN, OTP |
| KYC vault (kyc_checks) | NID fingerprint (SHA-256), match result, sanction tick, check time | catalogue, campaign data, export |
| Audit log | who, what, when, rule, transaction id | PIN, OTP, NID, card number |
| Export | city, channel, method, amounts, status, rule name | PIN, OTP, NID, full card number, names, device ids |

**Ours:** the vault is a separate schema (`kyc`) in the same database rather than a separate file. It is closed to the browser and to the Data API, and the server reaches it only through `kyc_record()` and `kyc_list()`; the export never touches it. That meets the brief's "KYC vault kept apart"; say this in the defence.

Mock e-KYC: NID of 10, 13 or 17 digits; **ending in `00`** = partial match, basic tier; **ending in `13`** = refused by the sanction check (from the class handout); profile keeps `****-****-last4`. ✅ (ours: separate `kyc` schema)

✅ An ops **KYC screen/endpoint** joining users with the vault: `GET /api/v1/ops/kyc` (match result and masked id only; opening it is audited).

### 1.5 Sign-in

PIN step, then a one-time code shown in a "mock SMS" box: "Valid 3 minutes. Shown here because this build runs on test money with no SMS gateway. The server keeps only a hash and deletes it on use." Plus "Send a new code". ✅

### 1.6 Channels

Send from the installed app = `app`; from a browser tab = `web`; QR payments = `qr`; agent cash-in and cash-out = `agent`. ✅

### 1.7 Agent desk and merchant desk

- **Agent:** shows e-float from the ledger and the code `A-01811000001`. "Cash-in a customer" debits the agent's float. Cash-out is started by the customer from their own app with the agent's code; when it posts, the float goes up and the agent hands over cash. Lists today's and recent cash-ins and cash-outs. ✅ API (cash-in via quote/confirm, balance, history)
- **Merchant:** shows takings from the ledger, a QR to "show this to pay", code `M-01911000001`, "No fee to the customer", payments today and takings today, recent payments. ✅ Group 2 endpoints: `/api/v1/merchant/today`, `/merchant/qr`, `/merchant/settle`, `/ops/settle-all`, `/api/cron/settle` (docs/API.md step 7).

### 1.8 Audit vocabulary they use

`login_pin_ok`, `login_ok`, `login_otp_failed`, `otp_resent`, `logout`, `send_attempt`, `send_posted`, `send_refused`, `send_failed`, `cash_in_attempt`, `cash_in_posted`, `cash_out_attempt`, `cash_out_posted`, `cash_out_refused`, `merchant_pay_attempt`, `merchant_pay_posted`, `merchant_pay_refused`, `hold_placed`, `hold_released`, `export_written`. ✅ Same names in ours (plus `login_locked`, `pin_failed`, `wallet_opened`, `kyc_refused`, `float_issued`, `hold_rejected`).

### 1.9 Export and data dictionary

Columns: `txn_id, occurred_at, city, channel, method, txn_type, amount_tk, fee_tk, status, rule_name, order_id`.

| Column | Type | Allowed | Blank? |
|---|---|---|---|
| txn_id | text(8) | A-Z 2-9, no 0/O/1/I | no |
| occurred_at | datetime | ISO 8601 with +06:00 | no |
| city | text | Dhaka, Chattogram, Sylhet, Khulna, Rajshahi, Barishal, Rangpur, Mymensingh | no |
| channel | text | app, web, agent, qr | no |
| method | text | mfs | no |
| txn_type | text | send, cash_in, cash_out, merchant_pay, reversal | no |
| amount_tk | integer | >= 1 | no |
| fee_tk | integer | >= 0 (negative only on a reversal) | no |
| status | text | success, failed, held | no |
| rule_name | text | the rule names | yes |
| order_id | text | | yes |

- The ops desk presses **Write export**; the same script runs from the command line. Files are served read-only at `/export/transactions.csv`, `data_dictionary.csv`, `data_dictionary.md`, so a Google Sheet can use `=IMPORTDATA("…/export/transactions.csv")` and Looker Studio connects to the Sheet.
- Their export size, as a benchmark: **383 rows**, 21 dates, 5 cities (Dhaka 184, Sylhet 60, Chattogram 57, Rajshahi 51, Khulna 31); types send 144, merchant_pay 118, cash_in 72, cash_out 49; status success 344, failed 30, held 9; channels app 144, agent 121, qr 118.

✅ Export endpoint, dictionary files, `npm run export`. Ours adds `product_line`, `delivery_tk`, `merchant_code`, `order_status` (see `STACK.md`).

### 1.10 Dashboard

Four numbers on top: **transactions** (389), **payment success rate** (91.8%), **fee revenue** (Tk 1,280), **held by fraud rules** (10). Six views: 1 Funnel · 2 Success rate by method · 3 Volume by day (Tk, success) · 4 Fee revenue by product · 5a Split by city · 5b Split by channel · 6 Held or blocked, by rule. Their ops page is a "rehearsal copy"; the submitted dashboard is Looker Studio. ⬜

### 1.11 Their API (for a native client)

`GET /api/v1/me`, `GET /api/v1/balance` (returns `"source": "ledger_entries: SUM(credit) - SUM(debit)"`), `GET /api/v1/quote?type=send&amount=500`, `GET /api/v1/history`, `GET /api/v1/fees`. The payment itself stays on the four screens so the fee is always shown before the PIN. ✅ Ours has all of them.

### 1.12 Ten things the class handout asks students to try (good demo checklist)

1. Sign in and read the balance ("read from the ledger just now"). 2. Send Tk 50; stop on the confirm screen: amount, fee Tk 5, total Tk 55; then the PIN. 3. Open the transaction id and read the three ledger lines; debits equal credits. 4. The receiver sees the same id as a credit. 5. Pay by QR (merchant code `M-…`), fee Tk 0. 6. Cash out Tk 200 at `A-…`: fee 1%, minimum Tk 10, shown before confirm. 7. Send more than you have: refused, ledger unchanged. 8. Pay a merchant six times in ten minutes: the sixth is held (`velocity`), visible in History and on the holds page. 9. Register with an invented NID: ending `00` = basic tier, ending `13` = refused; profile shows only the last four digits. 10. Find your row in the export after the ops desk writes it: id, city, channel, amount, fee, status, nothing else about you.

Also from the handout: the daily send limit refuses (not holds); the instructor can reset the data and the fictional rows come back exactly as before (a fixed-seed reset).

---

## Part 2 — Logic from the earlier prototype (`../app/`) to port for Groups 2–4

### 2.1 Fees and limits it used

| Item | Value |
|---|---|
| Merchant end-of-day settlement (paid by the shop) | 1% of unsettled takings |
| Cash-on-delivery handling (Store and Bazar) | Tk 20 |
| Bazar seller commission (paid by the seller) | 5% of item subtotal |
| Delivery fee | Dhaka Tk 60, every other city Tk 120 |
| `checkout_velocity` | 5 payment attempts in 10 minutes → next held |
| `high_cod` | COD basket above Tk 5,000 → held |

### 2.2 Shop rules (Groups 3 and 4)

| Rule | Action | Condition |
|---|---|---|
| `amount_mismatch` | refuse | The payment service returns an amount different from the order total: order stays unpaid, attempt logged |
| `checkout_velocity` | hold | More than 5 payment attempts on one account in 10 minutes: the next payment is held |
| `high_cod` | hold | A cash-on-delivery order above Tk 5,000 is held until the ops desk releases it |

### 2.3 Ledger postings it implemented (debits = credits)

**Group 2 — settlement:** debit `MU-<shop>` (all unsettled) · credit `MS-<shop>` (amount − 1%) · credit `SYS-FEE` (1%). Refused when there is nothing to settle. Ran on the merchant's "Settle now" and for all shops from the ops desk (most evenings ~21:30 in the seed).

**Group 3 — Store:**
- Paid by wallet: debit buyer · credit `SHOP-REV` subtotal · credit `SHOP-DLV` delivery.
- COD, when the courier collects at delivery: debit `COD-CLR` total · credit `SHOP-REV` · `SHOP-DLV` · `SYS-FEE` (COD fee).
- Refund: debit `SHOP-REV`, `SHOP-DLV` (and `SYS-FEE` for the COD fee) · credit the buyer. Refund row carries `fee_tk` = −(checkout fee).

**Group 4 — Bazar (escrow):**
- Paid: debit buyer · credit `ESCROW` total (seller payable stays 0).
- Delivered (release): debit `ESCROW` total · credit `S-<seller>` (subtotal − commission) · credit `SYS-FEE` commission · credit `MKT-DLV` delivery.
- COD delivered: debit `COD-CLR` total · credit `S-<seller>` (subtotal − commission) · `SYS-FEE` (commission + COD fee) · `MKT-DLV` delivery.
- Refund before delivery: debit `ESCROW` · credit buyer. After delivery: debit `S-<seller>`, `SYS-FEE`, `MKT-DLV` · credit buyer.

> **Difference to apply:** the prototype paid shop orders from the buyer's HatPay wallet (`W-`). This repo's Group 3/4 data model uses **`MFS-CLR`** (money collected by the outside MFS) as the debit side for **MFS** orders, so the shop works without a HatPay wallet. Use `MFS-CLR`; both accounts already exist.
>
> **Since 2026-12-02 (`docs/PLAN.md` D10):** the buyer may also choose **`method: hatpay`**, which debits their own `W-<wallet>` as the prototype did, after their HatPay PIN; its refund credits the wallet back. MFS and COD orders still use `MFS-CLR` / `COD-CLR` as above. See `docs/API.md` step 9b.

### 2.4 Order states and who moves them

`pending_payment` → `paid` → `packed` → `out_for_delivery` → `delivered` (MFS) · `placed` → `packed` → `out_for_delivery` → `delivered` (COD) · plus `held`, `refunded`, `cancelled`.

| Move | Store | Bazar |
|---|---|---|
| → paid | server only, after validation | server only, after validation |
| → packed, → out_for_delivery | ops desk | the order's seller (or ops) |
| → delivered | ops desk | **the buyer ("I received it") or ops, never the seller** |
| release/reject a hold, refund, cancel | ops desk | ops desk |

A Bazar bag may contain only one seller's items ("Your Bazar bag holds items from X; check that bag out first"). Stock is reserved at checkout and returned on cancel/refund/reject.

### 2.5 Mock payment page ("Test MFS")

The checkout creates a payment (`PAY…` id) for the order total; the payment page asks for the PIN and has a **test switch**: `normal` approves the full amount, `short` approves **Tk 100 less** (to show `amount_mismatch`), `decline` declines. The browser comes back with only the payment reference; the **server looks up the amount itself** and marks the order paid only if it equals the total ("the thank-you page is not proof"). `checkout_velocity` counted payment attempts (created payments) per account in the window.

### 2.6 Catalogue (fictional, reusable for the seed)

**Hatbazar Store (Group 3):** Sylhet garden tea 400 g Tk 320 (চা) · Mustard oil 1 l Tk 290 (তেল) · Chinigura rice 2 kg Tk 360 (চাল) · Masoor dal 1 kg Tk 150 (ডাল) · Turmeric powder 200 g Tk 120 (হলুদ) · Khejur gur 500 g Tk 380 (গুড়) · Sundarbans honey 500 g Tk 650 (মধু) · Cotton gamchha Tk 220 (গামছা) · Jute tote bag Tk 450 (পাট) · Clay water jug Tk 480 (কলস) · Bamboo basket Tk 390 (ঝুড়ি) · Nakshi kantha cushion cover Tk 650 (কাঁথা) · Mosquito net, double bed Tk 750 (মশারি).

**Hatbazar Bazar (Group 4), by seller:**
- Tangail Taant Ghar (`01611000001`): Tangail cotton saree Tk 2,400 · Half-silk Tangail saree Tk 4,800 · Handloom lungi Tk 850.
- Rangpur Shotoronji House (`01611000002`): Shotoronji rug 4×6 ft Tk 3,200 · Shotoronji runner Tk 1,450 · Wall hanging Tk 1,800.
- Rajshahi Aam Bagan (`01611000003`): Himsagar mangoes 5 kg Tk 1,100 · Langra mangoes 10 kg Tk 2,000 · Green mango pickle Tk 320.
- Khulna Golpata Crafts (`01611000004`): Cane mora stool Tk 1,200 · **Cane armchair Tk 6,500** (triggers `high_cod` on COD) · Hogla leaf mat Tk 650.

### 2.7 How its seed script produced 300+ realistic rows

- Fixed random seed (`mulberry32(20261129)`), so a reset gives the same rows; replays **21 days** ending yesterday with a moved clock through the real rules.
- Day 0: every customer cashes in Tk 4,000–20,000 at their city's agent.
- Each day 13–19 events at random times: 36% send · 20% merchant pay · 10% cash-out · 10% cash-in · 13% Store order · 11% Bazar order (COD 30–35%, 5% declined payments). Orders move forward over the next hours/days in working hours (9:00–21:00); ~6% stay out for delivery; ~5% refunded.
- Merchants settle most evenings (80%).
- Planted scenarios so every rule fires: three `velocity` bursts (6–7 quick shop payments), two `daily_send_limit` refusals plus one on a basic-tier wallet, two `cashout_after_cashin` (new device), two `amount_mismatch`, two `high_cod`, one `checkout_velocity` (five declines then a sixth attempt), a few insufficient-balance refusals; the ops desk releases some holds and rejects others the next morning.
- Result: ~510 export rows, 21+ dates, 8 cities, trial balance balanced.

### 2.8 Dashboard maths it used (computed from the export file)

- **Attempts** = rows of type send, cash_in, cash_out, merchant_pay, checkout. **Success rate** = successful attempts ÷ attempts.
- **Fee revenue** = Σ `fee_tk` where status = success (refunds carry a negative fee, so they net out).
- **Wallet funnel:** started → confirmed (not refused) → success → held. **Shop funnel:** orders created → payment attempts → paid or confirmed → delivered.
- **Volume by day:** Σ amount of successful attempts per date. **Fee by product:** Σ fee per `txn_type`. **Splits:** attempts per city and per channel. **Held or blocked by rule:** count per `rule_name` split into held / failed / success (released).

---

## Part 3 — Checklist: where this repo stands

| Area | Status |
|---|---|
| Ledger, `post_transaction()`, append-only audit, KYC vault, grants | ✅ |
| Sign-in (PIN + code), register with mock e-KYC, hardened limits | ✅ |
| Seed: test people and agent float (`npm run seed:basics`) | ✅ |
| Group 1: cash-in, send, cash-out, merchant pay, balance, history, transaction detail | ✅ |
| Group 1: daily + monthly send limits, velocity, cash-out after cash-in, hold review | ✅ |
| Fees endpoint (`GET /api/v1/fees`) | ✅ |
| Ops: transactions list, audit log search, KYC screen, trial balance page | ✅ endpoints (`/api/v1/ops/*`); screens come with the frontend |
| Group 2: merchant today/takings, QR payload, settlement (merchant + all shops) | ✅ endpoints; screens come with the frontend |
| Groups 3/4: catalogue and bag (one seller per Bazar bag) | ✅ endpoints (step 8) |
| Groups 3/4: checkout (MFS + COD), mock payment service with test switch, server validation (`amount_mismatch`) | ✅ endpoints (step 9) |
| Groups 3/4: order states, COD collection, cancel, refunds, buyer confirms delivery, escrow release | ✅ endpoints (step 10) |
| Group 4: seller desk and listings | ✅ endpoints (step 11) |
| Groups 3/4: `checkout_velocity`, `high_cod`, ops release / reject of orders | ✅ endpoints (step 12) |
| Export (`/export/*.csv`, dictionary, `npm run export`) | ✅ |
| 300+ row seed with planted rule scenarios (`npm run seed -- --reset`) | ✅ all four product lines |
| Memo rule candidate: `amount_spike` | ✅ |
