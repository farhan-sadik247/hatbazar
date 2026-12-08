// Reads what a scanned QR says, for the in-app scanner on "Pay a shop" (DESIGN.md Q1).
//
// A shop's QR holds the link `<site>/pay?to=M-01911000001&amount=120` (backend/lib/merchant/qr.ts);
// a plain shop code `M-01911000001` is accepted too. Only the shop code and the optional amount
// are taken from it: nothing is opened or followed, so a QR from another site cannot send the
// person anywhere. The shop's name and the total come from the server's quote before the PIN.

export type ShopQr = { to: string; amount: string };

const SHOP_CODE = /^M-01\d{9}$/;

function cleanCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return SHOP_CODE.test(code) ? code : null;
}

function cleanAmount(raw: string | null): string {
  if (!raw || !/^\d{1,7}$/.test(raw.trim())) return "";
  const n = Number(raw.trim());
  return n >= 1 ? String(n) : "";
}

/** The shop code and amount a QR carries, or null when it is not a HatPay shop QR. */
export function parseShopQr(text: string): ShopQr | null {
  const raw = text.trim();
  if (!raw || raw.length > 500) return null;

  const bare = cleanCode(raw);
  if (bare) return { to: bare, amount: "" };

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.pathname.replace(/\/+$/, "") !== "/pay") return null;

  const to = cleanCode(url.searchParams.get("to") ?? "");
  if (!to) return null;
  return { to, amount: cleanAmount(url.searchParams.get("amount")) };
}
