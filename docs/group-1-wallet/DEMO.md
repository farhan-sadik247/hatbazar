# Demo day: Hatbazar Wallet

Owner: project manager with the whole group. Rehearse once as a group before demo day.

## Set-up (10 minutes before)

- Laptop: ops desk signed in as `01511000001`, tabs open on Overview, Audit log, Export, and the Looker Studio dashboard.
- Phone: Hatbazar installed from `/app`, signed out. Customer `01711000001` (PIN 1234) has enough balance.
- Second customer for receiving: `01711000002`.
- Backup: phone hotspot, and `npm run dev` on a laptop if the hosted site is down (the database is in the cloud).
- Do not release or reject holds belonging to other groups.

## The ten minutes

| Time | Who | Show | Say |
|---|---|---|---|
| 0:00 | Product lead | Landing page | "Group 1, Hatbazar Wallet. For Rokeya in Gazipur, sending wages home to Rangpur." |
| 0:30 | Front end | Phone: sign in | PIN on its own step, then the code shown on screen |
| 2:00 | Front end | Send Tk 500 to 01711000002, stop on confirm | "Amount Tk 500, fee Tk 5, total Tk 505 — before the PIN." Then enter the PIN |
| 3:30 | Front end | Result | Read the transaction id aloud |
| 4:30 | Back end | Ledger slip / ops transaction page | "Sender debited 505, receiver credited 500, fee income 5. Debits equal credits." |
| 6:30 | Risk | Ops → Audit log, search the id | "`send_attempt`, then `send_posted`: who, what, when, no rule fired." Optionally show a prepared `velocity` hold |
| 8:00 | Data | Ops → Export → Write, then the dashboard | Point at transaction count, success rate or held-by-rule chart; say the number |
| 9:30 | Product lead | — | The decision in the memo, in one sentence |

If the network fails: switch to the hotspot and the laptop's `npm run dev`. The transaction must still be made live and found in the ledger and log. A recording does not count.

## Defence: one question per member

| Role | Likely question | Answer with |
|---|---|---|
| Product | Which licence would the live service need? Why does the prototype hold no real money? | "A licensed MFS issuer holds the e-money; ours is test money in our own database." `PRODUCT.md` |
| Front end | Where is the fee shown, and where does the balance come from? | Confirm screen W5; home W3 reads `SUM(credit) − SUM(debit)` |
| Back end | Why does this posting balance? | The ledger slip: 505 = 500 + 5; `post_transaction()` refuses unbalanced entries |
| Risk | What are the rules (two refuse, three hold), and what happens on the next hold? | `CONTROLS.md` table and playbook; `hold_placed` at contain |
| Data | Which chart gave the memo's number? Which column is missing on purpose? | The chart in `MEMO.md`; no PIN, code or NID column |
