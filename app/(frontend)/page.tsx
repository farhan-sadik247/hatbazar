import type { Metadata } from "next";

export const metadata: Metadata = { title: { absolute: "Hatbazar" } };

// The four products. When a group's area is live, give its entry an `href`
// and it becomes a link (see docs/WORKFLOW.md for who owns which route).
const PRODUCTS: { group: string; name: string; text: string; route: string; href?: string }[] = [
  {
    group: "Group 1, personal wallet",
    name: "HatPay",
    text: "Send money to any wallet, cash in and cash out at a Hatbazar Point agent. Fee and total before the PIN.",
    route: "/wallet",
    href: "/wallet",
  },
  {
    group: "Group 2, merchant QR",
    name: "HatPay QR",
    text: "A tea stall shows its QR, customers scan and pay, and the day's takings settle every evening.",
    route: "/merchant",
    href: "/merchant",
  },
  {
    group: "Group 3, online shop",
    name: "Store",
    text: "Hatbazar's own pantry and home goods. Pay by MFS or cash on delivery; paid only after the server checks.",
    route: "/store",
    href: "/store",
  },
  {
    group: "Group 4, marketplace with escrow",
    name: "Bazar",
    text: "Weavers, mango growers and cane makers sell here. The buyer's money waits in escrow until delivery.",
    route: "/bazar",
    href: "/bazar",
  },
];

export default function Home() {
  return (
    <>
      <section className="max-w-3xl pb-4 pt-6">
        <p lang="bn" className="mb-1.5 text-xl font-medium text-ink-3">
          এক হাটে লেনদেন, কেনাকাটা, হিসাব
        </p>
        <h1 className="mb-4 text-[clamp(2.6rem,1.8rem+4vw,4.6rem)] font-bold leading-[0.98]">
          Pay, sell and shop in one market, on one ledger.
        </h1>
        <p className="max-w-[56ch] text-lg text-ink-2">
          Hatbazar is a test-money wallet with agents, a pay-by-QR desk for shops, an online store
          and an escrow bazar. Every taka lands on a double-entry ledger and an audit log before it
          reaches the dashboard.
        </p>
      </section>

      <section
        aria-label="The four Hatbazar products"
        className="mt-12 grid grid-cols-1 border-t-2 border-ink sm:grid-cols-2 lg:grid-cols-4"
      >
        {PRODUCTS.map((p) => (
          <article
            key={p.name}
            className="flex flex-col gap-1.5 border-b border-line py-5 sm:px-5 lg:border-b-0 lg:border-r lg:last:border-r-0 lg:first:pl-0"
          >
            <span className="text-sm text-ink-3">{p.group}</span>
            <h2 className="mt-1 text-[1.6rem] font-semibold">{p.name}</h2>
            <p className="text-[0.95rem] text-ink-2">{p.text}</p>
            {p.href ? (
              <a href={p.href} className="mt-auto flex min-h-11 items-center font-semibold">
                Open {p.name}
              </a>
            ) : (
              <span className="mt-auto flex min-h-11 items-center text-sm text-ink-3">
                Being built at {p.route}
              </span>
            )}
          </article>
        ))}
      </section>

      <section className="mt-14 grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="mb-2 text-3xl font-semibold">The fee is on the screen before the PIN</h2>
          <p className="max-w-[60ch] text-ink-2">
            Every payment shows the amount, the fee and the total on a confirm screen, and only
            then asks for the PIN. Fees and limits are set in one place on the server and shown on
            the fees page.
          </p>
        </div>
        <div className="rounded-card border border-line bg-surface p-6">
          <h3 className="mb-2 text-xl font-semibold">Test accounts</h3>
          <p className="text-ink-2">
            Every test PIN is <b>1234</b>. The one-time code appears on screen; there is no SMS on
            test money.
          </p>
        </div>
      </section>
    </>
  );
}
