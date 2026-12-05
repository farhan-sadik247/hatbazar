import { ShopNav } from "@/frontend/components/shop/shop-nav";
import { STORE_NAV } from "@/frontend/lib/nav";

// Group 3. Browsing is public; the bag and checkout pages guard themselves (customers only).
export default function StoreLayout({ children }: LayoutProps<"/store">) {
  return (
    <>
      <ShopNav store="shop" items={STORE_NAV} />
      {children}
    </>
  );
}
