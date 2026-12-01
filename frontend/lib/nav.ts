// Section tabs for each desk. Plain data (no "use client"), so server layouts can import it
// and pass it to the client <SectionNav>.

export type NavItem = { href: string; label: string; exact?: boolean };

export const WALLET_NAV: NavItem[] = [
  { href: "/wallet", label: "Home", exact: true },
  { href: "/pay/send", label: "Send" },
  { href: "/pay/merchant", label: "Pay a shop" },
  { href: "/pay/cash-out", label: "Cash-out" },
  { href: "/wallet/history", label: "History" },
  { href: "/wallet/profile", label: "Profile" },
];

export const AGENT_NAV: NavItem[] = [
  { href: "/agent", label: "Desk", exact: true },
  { href: "/agent/cash-in", label: "Cash-in" },
  { href: "/agent/history", label: "History" },
];

export const MERCHANT_NAV: NavItem[] = [
  { href: "/merchant", label: "Today", exact: true },
  { href: "/merchant/qr", label: "QR card" },
  { href: "/merchant/settle", label: "Settle now" },
  { href: "/merchant/history", label: "History" },
  { href: "/merchant/profile", label: "Profile" },
];
