import Link from "next/link";
import { UserMenu } from "./user-menu";
import { HeaderNav } from "./header-nav";
import { MobileMenu } from "./mobile-menu";

// Shared top bar: wordmark, test-money pill, then links by role and the account (1024px and up)
// or a Menu button that opens the same in a sheet (below 1024px).
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:gap-5">
        <Link
          href="/"
          aria-label="Hatbazar home"
          className="flex items-baseline gap-2 text-ink no-underline"
        >
          <span
            lang="bn"
            className="relative stretch-narrow text-[1.6rem] font-bold leading-none after:absolute after:inset-x-0 after:-bottom-[5px] after:h-1 after:rounded-sm after:bg-haldi"
          >
            হাটবাজার
          </span>
          <span className="hidden text-[0.95rem] font-semibold text-ink-2 sm:inline">Hatbazar</span>
        </Link>
        <span className="whitespace-nowrap rounded-full bg-haldi-wash px-2.5 py-0.5 text-xs font-semibold text-haldi-deep">
          Test money
        </span>
        <HeaderNav />
        <UserMenu />
        <MobileMenu />
      </div>
    </header>
  );
}
