import { ShopNav } from "@/frontend/components/shop/shop-nav";
import { BAZAR_NAV } from "@/frontend/lib/nav";

// Group 4. Browsing is public; the bag and checkout pages guard themselves (customers only).
export default function BazarLayout({ children }: LayoutProps<"/bazar">) {
  return (
    <>
      <ShopNav store="market" items={BAZAR_NAV} />
      {children}
    </>
  );
}
