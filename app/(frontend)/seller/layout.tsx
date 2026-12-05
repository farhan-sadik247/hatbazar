import { RequireRole } from "@/frontend/components/require-role";
import { SectionNav } from "@/frontend/components/section-nav";
import { SELLER_NAV } from "@/frontend/lib/nav";

// Group 4: seller navigation stays at the top; role protection and child routes are unchanged.
export default function SellerLayout({ children }: LayoutProps<"/seller">) {
  return (
    <RequireRole roles={["seller"]}>
      <div className="g4-seller-nav">
        <SectionNav items={SELLER_NAV} label="Seller desk" />
      </div>
      <div className="g4-seller-content">{children}</div>
    </RequireRole>
  );
}
