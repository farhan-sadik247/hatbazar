// Section tabs for each desk. Plain data (no "use client"), so server layouts can import it
// and pass it to the client <SectionNav>.

/** `badge`: a count shown on the tab (e.g. items in the bag). */
export type NavItem = { href: string; label: string; exact?: boolean; badge?: number };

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

export const STORE_NAV: NavItem[] = [
  { href: "/store", label: "Store", exact: true },
  { href: "/store/bag", label: "Bag" },
  { href: "/store/checkout", label: "Checkout" },
  { href: "/orders", label: "My orders" },
];

export const BAZAR_NAV: NavItem[] = [
  { href: "/bazar", label: "Bazar", exact: true },
  { href: "/bazar/bag", label: "Bag" },
  { href: "/bazar/checkout", label: "Checkout" },
  { href: "/orders", label: "My orders" },
];

/** /orders is shared by the Store and the Bazar: its tabs lead back to both. */
export const ORDERS_NAV: NavItem[] = [
  { href: "/store", label: "Store", exact: true },
  { href: "/bazar", label: "Bazar", exact: true },
  { href: "/orders", label: "My orders" },
];

export const SELLER_NAV: NavItem[] = [
  { href: "/seller", label: "Desk", exact: true },
  { href: "/seller/orders", label: "Orders" },
  { href: "/seller/listings", label: "Listings" },
  { href: "/seller/profile", label: "Profile" },
];

export const OPS_NAV: NavItem[] = [
  { href: "/ops", label: "Overview", exact: true },
  { href: "/ops/holds", label: "Holds" },
  { href: "/ops/transactions", label: "Transactions" },
  { href: "/ops/orders", label: "Orders" },
  { href: "/ops/audit", label: "Audit log" },
  { href: "/ops/kyc", label: "KYC" },
  { href: "/ops/people", label: "People" },
  { href: "/ops/money", label: "Float and settlement" },
  { href: "/ops/reconciliation", label: "Reconciliation" },
  { href: "/ops/export", label: "Export" },
  { href: "/ops/dashboard", label: "Dashboard" },
];
