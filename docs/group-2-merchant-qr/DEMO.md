# Demo day: Hatbazar Pay by QR

## Set-up

- Tablet or second phone: merchant `01911000001` signed in on `/merchant`, QR visible, facing the room.
- Phone: Hatbazar installed, customer `01711000001` signed out, balance above Tk 500.
- Laptop: ops desk `01511000001` on Overview, Audit log, Export; Looker Studio open.
- Backup: phone hotspot, and `npm run dev` on a laptop if the hosted site is down.

## The ten minutes

| Time | Who | Show | Say |
|---|---|---|---|
| 0:00 | Product | Landing | "Group 2, Hatbazar Pay by QR, for Jamal's tea stall in Mirpur." |
| 0:30 | Front end | Customer signs in: PIN, then code | |
| 2:00 | Front end | Scan the merchant's QR → amount Tk 120 → confirm screen | "Fee: Free. Total Tk 120, shown before the PIN." Enter PIN |
| 3:30 | Front end | Result + id; merchant screen shows the payment arrive | Read the id |
| 4:30 | Back end | Ledger slip; then press "Settle now" on the merchant | "Customer debited 120, shop's unsettled credited 120. Settlement: unsettled debited, settled and fee credited. Debits equal credits." |
| 6:30 | Risk | Audit log for the id, plus a prepared `velocity` hold | "`merchant_pay_attempt`, `merchant_pay_posted`; here a hold named `velocity`." |
| 8:00 | Data | Write export → dashboard | Say one number: takings per day or held-by-rule |
| 9:30 | Product | — | The memo's decision |

## Defence

| Role | Question | Answer with |
|---|---|---|
| Product | Which licence for live? | MFS issuer or PSP that acquires and settles the shop |
| Front end | Where is the fee shown? Where does the balance come from? | Q2 confirm ("Free"); Q3 reads `MU`/`MS` from the ledger |
| Back end | Why does settlement balance? | 3,460 = 3,425 + 35 |
| Risk | What stops a stolen phone draining a wallet at a shop? | `velocity` hold; playbook; held payments never reach takings |
| Data | Which column is missing on purpose? | No PIN, code, NID, customer name |
