import Link from "next/link";

// Site footer. One brand moment (the Bangla line from the landing page, with the haldi underline
// the wordmark uses), two short link groups, and a bottom row with the copyright and the
// test-money line every page must carry. Kept compact: links are 32px tap rows on phones and
// plain 28px rows from md up.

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
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-6 md:grid-cols-[minmax(0,1fr)_auto_auto] md:gap-x-16">
        <div className="max-w-sm">
          <p lang="bn" className="stretch-narrow inline-block border-b-[3px] border-haldi pb-0.5 text-[1.35rem] font-bold leading-tight text-ink">
            এক হাটে লেনদেন, কেনাকাটা, হিসাব
          </p>
          <p className="mt-2 text-sm text-ink-2">Send money, pay a shop, buy from the Store and the Bazar. One ledger behind all of it.</p>
        </div>
        {/* Side by side on phones; on wider screens each group takes its own column of the grid. */}
        <div className="grid grid-cols-2 gap-6 md:contents">
          <FooterLinks title="Products" links={PRODUCTS} />
          <FooterLinks title="Help" links={HELP} />
        </div>
      </div>
      <div className="border-t border-line-soft">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-5 py-3 text-[13px] text-ink-3 md:flex-row md:items-center md:justify-between md:gap-6">
          <p className="shrink-0">© 2026 Hatbazar. All rights reserved.</p>
          <p className="md:text-right">Hatbazar is a fictional product built for ITS 501 at BRACU SICIP. Test money only: no real customer, NID or live provider.</p>
        </div>
      </div>
    </footer>
  );
}

function FooterLinks({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="font-sans text-sm font-semibold [font-stretch:100%]">{title}</h2>
      <ul className="mt-1.5 grid">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="inline-flex min-h-8 items-center text-sm text-ink-2 no-underline hover:text-neel hover:underline md:min-h-7">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
