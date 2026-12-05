import { OrdersNav } from "@/frontend/components/shop/orders-nav";

// Shared by the Store and the Bazar (Groups 3 + 4). The pages guard themselves; the tabs show
// for customers only.
export default function OrdersLayout({ children }: LayoutProps<"/orders">) {
  return (
    <>
      <OrdersNav />
      {children}
    </>
  );
}
