import { RequireRole } from "@/frontend/components/require-role";
import { QrLinkKeeper } from "@/frontend/components/wallet/qr-link-keeper";
import { WalletTabs } from "@/frontend/components/wallet/wallet-tabs";

// Group 1: every page under /wallet and /pay. Customers only.
export default function WalletLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <QrLinkKeeper />
      <RequireRole roles={["customer"]}>
        <WalletTabs />
        {children}
      </RequireRole>
    </>
  );
}
