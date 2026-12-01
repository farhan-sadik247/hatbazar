// Site footer. One brand moment (the Bangla line from the landing page, with the haldi underline
// the wordmark uses) and a bottom row with the copyright and the test-money line every page must
// carry. Groups add link lists here once their pages exist (core review needed).

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface print:hidden">
      <div className="mx-auto max-w-6xl px-5 py-6">
        <p lang="bn" className="stretch-narrow inline-block border-b-[3px] border-haldi pb-0.5 text-[1.35rem] font-bold leading-tight text-ink">
          এক হাটে লেনদেন, কেনাকাটা, হিসাব
        </p>
        <p className="mt-2 max-w-sm text-sm text-ink-2">Send money, pay a shop, buy from the Store and the Bazar. One ledger behind all of it.</p>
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
