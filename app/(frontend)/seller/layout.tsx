import { RequireRole } from "@/frontend/components/require-role";
import { SectionNav } from "@/frontend/components/section-nav";
import { SELLER_NAV } from "@/frontend/lib/nav";

// Group 4: the Bazar seller's desk. Sellers only; each sees only their own listings and orders.
export default function SellerLayout({ children }: LayoutProps<"/seller">) {
  return (
    <RequireRole roles={["seller"]}>
      <SectionNav items={SELLER_NAV} label="Seller desk" />
      {children}
    </RequireRole>
  );
}
