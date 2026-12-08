import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { BookCheck, Eye, FlaskConical, QrCode, Store, Users, WalletMinimal } from "lucide-react";
import { LandingActions } from "@/frontend/components/landing-actions";
import { LedgerSlip } from "@/frontend/components/ui/ledger-slip";

export const metadata: Metadata = { title: { absolute: "Hatbazar" } };

// The landing page follows the brand line, এক হাটে লেনদেন, কেনাকাটা, হিসাব ("in one market:
// payments, shopping, the books"). Its three words are the three bands of the page:
//   লেনদেন   → HatPay (the wallet, pay-by-QR for shops)
//   কেনাকাটা → Hatbazar shopping (the Store, the Bazar)
//   হিসাব    → the ledger and the rules behind every payment
// The hero shows the product's own artefact: a খতিয়ান ledger slip (the same component as the
// result screen), filled with an example payment and labelled as one. It prints in once, which is
// the page's only motion (and it respects reduced motion).
//
// A row whose group's pages are not built yet shows "Being built at /route"; once they exist,
// give it a `link` instead (docs/WORKFLOW.md says who owns which route).

type Row = { name: string; who: string; text: string; icon: typeof Store; route?: string; link?: { href: string; label: string } };

const PAYMENTS: Row[] = [
  {
    name: "HatPay wallet",
    who: "For everyone, built by Group 1",
    text: "Send money to any wallet, pay a shop by QR, and cash in or out at a Hatbazar Point agent. The fee and total come before the PIN.",
    icon: WalletMinimal,
    link: { href: "/wallet", label: "Open the wallet" },
  },
  {
    name: "HatPay QR",
    who: "For shops, built by Group 2",
    text: "A tea stall shows its QR, customers scan and pay with no fee, and the day's takings settle every evening.",
    icon: QrCode,
    link: { href: "/merchant", label: "Open the merchant desk" },
  },
];

const SHOPPING: Row[] = [
  {
    name: "Store",
    who: "Hatbazar's own shop, built by Group 3",
    text: "Pantry and home goods, sold and delivered by Hatbazar. Pay on Test MFS or cash on delivery; an order counts as paid once the server checks the payment.",
    icon: Store,
    link: { href: "/store", label: "Shop the Store" },
  },
  {
    name: "Bazar",
    who: "Independent sellers, built by Group 4",
    text: "Weavers, mango growers and cane makers sell here. Your money waits in escrow and reaches the seller only after you confirm delivery.",
    icon: Users,
    link: { href: "/bazar", label: "Shop the Bazar" },
  },
];

const BOOKS: Row[] = [
  { name: "The fee before the PIN", who: "On every payment", text: "A confirm screen shows the amount, the fee and the total. Only then does it ask for your PIN.", icon: Eye },
  { name: "Written down twice", who: "Double-entry ledger", text: "Every taka is a debit on one account and a credit on another, with an audit line for each attempt.", icon: BookCheck },
  {
    name: "Test money only",
    who: "Nothing here is real",
    text: "No real customer, NID or payment company. Fees, limits and rules are set on the server.",
    icon: FlaskConical,
    link: { href: "/fees", label: "See every fee and limit" },
  },
];

// An example only: what the slip looks like after a cup of tea is paid by QR at a shop.
const EXAMPLE = {
  txnId: "PR7ZK2QA",
  type: "merchant_pay",
  status: "success",
  channel: "app",
  city: "Dhaka",
  lines: [
    { account: "W-01711000001", name: "Farzana Akter, wallet", debit: 120, credit: 0 },
    { account: "MU-01911000001", name: "Tong Cha Corner, takings", debit: 0, credit: 120 },
  ],
  totalDebit: 120,
  totalCredit: 120,
  balanced: true,
};

export default function Home() {
  return (
    <>
      <section className="grid items-center gap-10 pb-4 pt-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-16 lg:pt-6">
        <div>
          <p lang="bn" className="mb-2 text-xl font-medium text-ink-3">
            এক হাটে লেনদেন, কেনাকাটা, হিসাব
          </p>
          <h1 className="mb-5 text-[clamp(2.5rem,1.7rem+3.8vw,4.5rem)] font-bold leading-[0.96]">Pay, sell and shop in one market, on one ledger.</h1>
          <p className="mb-7 max-w-[52ch] text-lg text-ink-2">
            HatPay moves the money: a wallet with agents, and pay-by-QR for shops. Hatbazar is where you shop: our own Store, and a Bazar of independent sellers.
          </p>
          <LandingActions />
          <div className="mt-6 flex max-w-[52ch] items-start gap-3 rounded-field bg-haldi-wash px-4 py-3 text-[15px] text-ink-2">
            <span className="mt-0.5 shrink-0 whitespace-nowrap rounded-full border border-haldi px-2.5 py-0.5 text-xs font-semibold text-haldi-deep">Test money</span>
            <p>
              Nothing here is real money, so try anything. Every test PIN is <b className="text-ink">1234</b> and the one-time code shows on screen.{" "}
              <Link href="/login">Choose a test account</Link>
            </p>
          </div>
        </div>

        <figure className="mx-auto w-full max-w-md lg:mr-0">
          <LedgerSlip {...EXAMPLE} className="drop-shadow-[0_14px_28px_rgba(21,23,46,0.13)] lg:rotate-[1.2deg] lg:motion-reduce:rotate-0" />
          <figcaption className="mt-4 text-center text-[13px] text-ink-3">An example slip: a cup of tea for Tk 120, paid by HatPay QR. Both sides match.</figcaption>
        </figure>
      </section>

      <Band bn="লেনদেন" en="Payments, with HatPay" lead="Your HatPay balance is the money you send, pay shops with and cash out." rows={PAYMENTS} />
      <Band bn="কেনাকাটা" en="Shopping, at Hatbazar" lead="Two different shops. Orders are paid on Test MFS or in cash, not from your HatPay balance." rows={SHOPPING} />
      <Band bn="হিসাব" en="The books" lead="What holds for every taka, whichever product it moves through." rows={BOOKS} />
    </>
  );
}

function Band({ bn, en, lead, rows }: { bn: string; en: string; lead: string; rows: Row[] }) {
  return (
    <section className="mt-16 grid gap-6 border-t-2 border-ink pt-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-12">
      <div>
        <h2>
          <span lang="bn" className="stretch-narrow block text-[clamp(3.2rem,2.5rem+2.8vw,5.25rem)] font-bold leading-[0.9]">
            {bn}
          </span>
          <span className="mt-3 block text-xl font-semibold">{en}</span>
        </h2>
        <p className="mt-1.5 max-w-[36ch] text-[15px] text-ink-2">{lead}</p>
      </div>
      <ul className="divide-y divide-line border-b border-line">
        {rows.map((r) => (
          <RowItem key={r.name} row={r} />
        ))}
      </ul>
    </section>
  );
}

function RowItem({ row }: { row: Row }): ReactNode {
  const Icon = row.icon;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 py-5 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-start">
      <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-neel-wash text-neel">
        <Icon size={20} strokeWidth={1.75} />
      </span>
      <div className="min-w-0">
        <h3 className="text-2xl font-semibold leading-tight">{row.name}</h3>
        <p className="text-[13px] font-medium text-ink-3">{row.who}</p>
        <p className="mt-1.5 max-w-[60ch] text-[15px] text-ink-2">{row.text}</p>
      </div>
      {row.link ? (
        <Link href={row.link.href} className="col-start-2 inline-flex min-h-11 items-center whitespace-nowrap font-semibold md:col-start-3 md:self-center">
          {row.link.label}
        </Link>
      ) : row.route ? (
        <span className="col-start-2 inline-flex min-h-11 items-center whitespace-nowrap text-sm text-ink-3 md:col-start-3 md:self-center">Being built at {row.route}</span>
      ) : null}
    </li>
  );
}
