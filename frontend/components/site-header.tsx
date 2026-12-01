import { HeaderBrand } from "./header-brand";
import { UserMenu } from "./user-menu";
import { HeaderNav } from "./header-nav";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";

// Shared top bar: wordmark (HatPay on the wallet pages, Hatbazar elsewhere), links by role, then on
// the right the light / dark switch and the account menu (1024px and up) or a Menu button that
// opens the same in a sheet (below 1024px). "Test money" is said on the landing page and in the footer.
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:gap-5">
        <HeaderBrand />
        <HeaderNav />
        <ThemeToggle className="ml-auto" />
        <UserMenu />
        <MobileMenu />
      </div>
    </header>
  );
}
