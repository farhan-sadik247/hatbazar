import Link from "next/link";

// Site footer. One brand moment (the Bangla line from the landing page, with the haldi underline
// the wordmark uses), two short link groups, and the test-money line every page must carry.

const PRODUCTS = [
  { href: "/wallet", label: "HatPay wallet" },
  { href: "/merchant", label: "HatPay QR for shops" },
  { href: "/store", label: "Hatbazar Store" },
  { href: "/bazar", label: "Hatbazar Bazar" },
];

const HELP = [
  { href: "/app", label: "Install the app" },
  { href: "/fees", label: "Fees, limits and rules" },
  { href: "/register", label: "Open a wallet" },
  { href: "/login", label: "Sign in" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface print:hidden">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 pb-8 pt-10 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="max-w-sm">
          <p lang="bn" className="stretch-narrow inline-block border-b-4 border-haldi pb-1 text-[1.65rem] font-bold leading-tight text-ink">
            এক হাটে লেনদেন, কেনাকাটা, হিসাব
          </p>
          <p className="mt-3 text-[15px] text-ink-2">Send money, pay a shop, buy from the Store and the Bazar. One ledger behind all of it.</p>
        </div>
        {/* Side by side on phones; on wider screens each group takes its own column of the grid. */}
        <div className="grid grid-cols-2 gap-6 md:contents">
          <FooterLinks title="Products" links={PRODUCTS} />
          <FooterLinks title="Help" links={HELP} />
        </div>
      </div>
      <div className="border-t border-line-soft">
        <p className="mx-auto max-w-6xl px-5 py-4 text-[13px] text-ink-3">
          Hatbazar is a fictional product built for ITS 501 at BRACU SICIP. Test money only: no real customer, NID or live provider.
        </p>
      </div>
    </footer>
  );
}

function FooterLinks({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="font-sans text-[15px] font-semibold [font-stretch:100%]">{title}</h2>
      <ul className="mt-2 grid gap-0.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="inline-flex min-h-9 items-center text-[15px] text-ink-2 no-underline hover:text-neel hover:underline">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
