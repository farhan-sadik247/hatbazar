// Fixed lists the screens need to draw a form. The server re-checks every value;
// these only fill dropdowns and the "test accounts" helper.

/** Same list as backend/lib/core/config.ts CITIES (the register form's dropdown). */
export const CITIES = ["Dhaka", "Chattogram", "Sylhet", "Khulna", "Rajshahi", "Barishal", "Rangpur", "Mymensingh"] as const;

/** The seeded test people (README "Test accounts"). All fictional; every PIN is 1234. */
export const TEST_ACCOUNTS: { walletId: string; name: string; role: string; note: string }[] = [
  { walletId: "01711000001", name: "Farzana Akter", role: "Customer", note: "Dhaka, full tier" },
  { walletId: "01711000002", name: "Tanvir Hasan", role: "Customer", note: "Chattogram" },
  { walletId: "01711000004", name: "Imran Hossain", role: "Customer", note: "Khulna, basic tier" },
  { walletId: "01811000001", name: "Hatbazar Point Mirpur", role: "Agent", note: "Cash-in, cash-out" },
  { walletId: "01911000001", name: "Tong Cha Corner", role: "Merchant", note: "HatPay QR shop" },
  { walletId: "01611000001", name: "Tangail Taant Ghar", role: "Bazar seller", note: "Seller desk" },
  { walletId: "01511000001", name: "Ops Desk", role: "Ops desk", note: "Holds, audit, export" },
];

export const TEST_PIN = "1234";

/** Only same-site paths are allowed as a ?next= target after sign-in. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  if (next.startsWith("/login") || next.startsWith("/api/")) return null;
  return next;
}
