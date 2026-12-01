import { HeaderBrand } from "./header-brand";
import { ThemeToggle } from "./theme-toggle";

// Shared top bar: the wordmark (HatPay on the wallet pages once they exist, Hatbazar elsewhere)
// and the light / dark switch. Groups add their nav links here once their pages exist
// (core review needed). "Test money" is said on the landing page and in the footer.
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:gap-5">
        <HeaderBrand />
        <ThemeToggle className="ml-auto" />
      </div>
    </header>
  );
}
