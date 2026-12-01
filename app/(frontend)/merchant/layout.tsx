import { RequireRole } from "@/frontend/components/require-role";
import { SectionNav } from "@/frontend/components/section-nav";
import { MERCHANT_NAV } from "@/frontend/lib/nav";

// Group 2: the shop's side of HatPay QR. Merchants only.
export default function MerchantLayout({ children }: LayoutProps<"/merchant">) {
  return (
    <RequireRole roles={["merchant"]}>
      <SectionNav items={MERCHANT_NAV} label="Merchant desk" />
      {children}
    </RequireRole>
  );
}
