"use client";

import { SectionNav } from "@/frontend/components/section-nav";
import { WALLET_NAV } from "@/frontend/lib/nav";

// Customer tabs from 1024 px up. Below that the phone tab bar (BottomNav) takes over.
// SectionNav reads the URL inside its own Suspense and marks the current tab.
export function WalletTabs() {
  return (
    <div className="hidden lg:block">
      <SectionNav items={WALLET_NAV} label="Wallet" />
    </div>
  );
}
