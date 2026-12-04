# Design system

Visual reference: [`../frontend/design/hatbazar-ui-design.html`](../frontend/design/hatbazar-ui-design.html). Open it in a browser. Every screen id below (W1, Q3, S2 …) is a frame on that page.

When this document and the design page disagree, ask the front-end owners and fix one of them the same day.

## 1. Idea in one line

A haat (village market) on one honest ledger: **indigo (neel)** for actions and trust, **turmeric (haldi)** for the one thing to look at on each screen — the fee, the total, the ledger stamp. Everything else stays quiet.

## 2. Tokens

### Colour

| Token | Hex | Use |
|---|---|---|
| `ink` | `#15172E` | Body text, slip header, dark stat cards |
| `ink-2` | `#464A63` | Secondary text |
| `ink-3` | `#6B6F86` | Hints, captions, metadata |
| `paper` | `#F1F2F6` | Page background |
| `surface` | `#FFFFFF` | Cards, inputs |
| `line` | `#D9DBE4` | Borders |
| `line-soft` | `#E8E9EF` | Row dividers |
| `neel` | `#2B3BAA` | Primary buttons, links, active nav |
| `neel-deep` | `#1B2675` | Hover, mock payment header |
| `neel-wash` | `#E7E9F8` | Selected state, focus glow |
| `haldi` | `#F2B10B` | Fee box border, stamp, focus ring, wordmark underline |
| `haldi-deep` | `#8A6200` | Text on haldi-wash |
| `haldi-wash` | `#FDF2D0` | Total row, test-money pill |
| `leaf` / `leaf-wash` | `#1C7148` / `#E2F1E9` | Posted, money in |
| `chili` / `chili-wash` | `#B8321F` / `#FBE6E2` | Refused, errors |
| `hold` / `hold-wash` | `#8A5A00` / `#FCEFD2` | Held for review |

Never use pink (`#E2136E`-like) or orange (`#F7941D`-like) as a brand colour: they belong to live providers.

### Type

One family for both scripts: **Anek Bangla** (Google Fonts, variable `wdth 75–125`, `wght 300–800`). Load it with `next/font/google`.

| Style | Size / weight / width | Use |
|---|---|---|
| Display | 46–56 px, 700, width 75% | Page titles, balances |
| H2 | 30–36 px, 700, width 75% | Section titles, "Check before you confirm" |
| H3 | 18–20 px, 650 | Panel titles |
| Body | 16 px, 400, line-height 1.5 | All running text |
| Hint | 13 px, 400, `ink-3` | Field hints, captions |
| Money | width 75–87.5%, 700, `tabular-nums` | Every amount |
| Id | width 87.5%, 600, letter-spacing 0.04em | Transaction ids, wallet ids |

### Shape and space

- Radius: 8 px (small buttons, chips inside tables), 12 px (inputs, buttons), 18–20 px (cards, phone panels), 99 px (chips, pills).
- Spacing scale: 4, 8, 12, 16, 24, 32, 48 px.
- Shadows: almost none. Separate surfaces with `line` borders, not shadows.

### Tailwind setup (put in `tailwind.config.ts`)

```ts
theme: {
  extend: {
    colors: {
      ink: { DEFAULT: '#15172E', 2: '#464A63', 3: '#6B6F86' },
      paper: '#F1F2F6', line: { DEFAULT: '#D9DBE4', soft: '#E8E9EF' },
      neel: { DEFAULT: '#2B3BAA', deep: '#1B2675', wash: '#E7E9F8' },
      haldi: { DEFAULT: '#F2B10B', deep: '#8A6200', wash: '#FDF2D0' },
      leaf: { DEFAULT: '#1C7148', wash: '#E2F1E9' },
      chili: { DEFAULT: '#B8321F', wash: '#FBE6E2' },
      hold: { DEFAULT: '#8A5A00', wash: '#FCEFD2' },
    },
    fontFamily: { sans: ['var(--font-anek)', 'system-ui', 'sans-serif'] },
    borderRadius: { field: '12px', card: '20px' },
  },
}
```

## 3. Components

Build these once in `frontend/components/` and reuse them. Do not restyle them per page.

| Component | Rules |
|---|---|
| `Button` | Variants: `primary` (neel), `quiet` (white, line border), `danger` (white, chili text). Min height 48 px (40 px in tables). Label names the action: "Send Tk 505", "Settle Tk 3,460 now". |
| `Input` | Visible label above, hint below, error below the hint. 52–60 px tall. Never placeholder-only labels. `aria-invalid` + `aria-describedby` on error. |
| `AmountInput` | `Tk` prefix inside the field, numeric keyboard (`inputmode="numeric"`), whole taka only. |
| `Steps` | Four segments: Details, Fee and total, PIN, Result. Current = haldi, done = neel. |
| `FeeBox` | The only haldi-bordered box on a screen. Lines: Amount, Fee (shows "Free" when 0), Total on a haldi-wash row. Appears on every confirm screen. |
| `PinPad` | Dots, no echo of digits, 3 × 4 keypad on phones. |
| `MockSms` | Dark bubble showing the one-time code, with the line "Shown here because test money has no SMS". |
| `Badge` | Posted (leaf), Refused (chili), Held (hold), Info (neel). Always has a word, never colour alone. |
| `RuleName` | Monospace-feel width 87.5%, hold colour, e.g. `velocity`. |
| `LedgerSlip` | Ink header "খতিয়ান · Ledger slip ID", meta line, Account / Debit / Credit table, totals, torn bottom edge, round "মিলেছে / Balanced" stamp. Shown on every result and transaction page. |
| `ActivityRow` | Icon dot, "Sent to Sadia Islam", time + id, signed amount; held/refused rows show a Badge. |
| `StatusTrack` | Four steps for orders: Paid (or Placed), Packed, Out for delivery, Delivered, each with its time. |
| `StatCard` | Label, big number, one-line note. Dark variant for the number that matters most on that page. |
| `ProductSign` | Products have no photos: a tinted tile with a large Bangla word (চা, মধু, শাড়ি) in the product's hue, with an inner border, like a stall board. |

Icons: **Lucide** (`lucide-react`), stroke 1.75, sizes 18 / 20 / 24. Never emoji.

## 4. Screen inventory

| Id | Screen | Group | Route (suggested) |
|---|---|---|---|
| W1 | Sign in (PIN step) | 1, 2 | `/login` |
| W2 | One-time code | 1, 2 | `/login` (second step, same page) |
| W3 | Wallet home | 1, 2 | `/wallet` |
| W4 | Send: details | 1, 2 | `/pay/send` |
| W5 | Send: fee and total | 1, 2 | `/pay/send` (step 2) |
| W6 | Send: PIN | 1, 2 | `/pay/send` (step 3) |
| W7 | Result + ledger slip | 1, 2 | `/txn/[id]?result=1` |
| W8 | History | 1, 2 | `/wallet/history` |
| W9 | Held result | 1, 2 | `/txn/[id]?result=1` |
| Q1 | Pay a shop: scan or type | 1 | `/pay/merchant`; a shop's QR opens `/pay?to=M-…&amount=…` |
| Q2 | Pay a shop: confirm | 1 | `/pay/merchant` (step 2) |
| Q3 | Merchant takings + QR | 2 | `/merchant` |
| Q4 | Settlement | 2 | `/merchant/settle` |
| S1 | Store catalogue | 3 | `/store` |
| S2 | Bag and checkout | 3, 4 | `/store/checkout`, `/bazar/checkout` |
| S3 | Mock payment page | 3, 4 | `/mock-pay/[paymentId]` |
| S4 | Paid order + audit trail | 3, 4 | `/orders/[id]` |
| B1 | Bazar product with escrow note | 4 | `/bazar/p/[id]` |
| B2 | Seller desk, held funds | 4 | `/seller` |
| B3 | Buyer confirms delivery | 4 | `/orders/[id]` |
| O1 | Ops: holds | all | `/ops/holds` |
| O2 | Ops: dashboard preview | all | `/ops/dashboard` |

Screens not drawn yet but needed (build them in the same style): register, profile, agent desk and cash-in (G1/G2), cash-out confirm, ops overview with trial balance, audit log, KYC vault view, export page.

## 5. Writing on screens

- Sentence case everywhere. No ALL-CAPS labels.
- Buttons say what happens: "Confirm with PIN", "Settle Tk 3,460 now", "I received it". Never "Submit" or "OK".
- One name per action through the whole flow: the button "Send Tk 505" leads to the result "Sent".
- Errors say what is wrong and how to fix it, next to the field: "Not enough balance. The wallet has Tk 1,235 and this needs Tk 4,343."
- Holds always name the rule and say the balance did not change.
- Empty states tell the user what to do next: "No orders yet. Browse the Store."
- Write amounts as `Tk 1,25,000`, never `৳` mixed with `Tk` on the same screen.
- Bangla is for brand moments (wordmark, product signs, the slip stamp); instructions are in English unless the group decides to ship a Bangla UI.

## 6. Accessibility and quality floor

- Touch targets at least 44 × 44 px; 8 px between targets.
- Visible focus: 3 px haldi outline. Never remove focus rings.
- Text contrast at least 4.5 : 1 (all tokens above pass on their intended backgrounds).
- Status is never colour-only: badges carry words, rows carry icons.
- Errors use `role="alert"`; success and status messages use `role="status"`.
- Forms keep the user's input after a server error (except PIN fields).
- Confirm before irreversible actions: release/reject hold, refund, settlement, "I received it".
- Respect `prefers-reduced-motion`. The only planned motion is the ledger slip printing in on the result screen.
- Test at 375 px, 768 px and 1280 px.
