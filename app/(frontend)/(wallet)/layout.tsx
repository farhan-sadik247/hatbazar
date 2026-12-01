import { RequireRole } from "@/frontend/components/require-role";
import { SectionNav } from "@/frontend/components/section-nav";
import { WALLET_NAV } from "@/frontend/lib/nav";

// Group 1, customer side: every page under /wallet and /pay is for a signed-in customer.
export default function WalletLayout({ children }: LayoutProps<"/">) {
  return (
    <RequireRole roles={["customer"]}>
      <SectionNav items={WALLET_NAV} label="Wallet" hideOnPhone />
      {children}
    </RequireRole>
  );
}
