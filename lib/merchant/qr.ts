// The shop's QR code: "show this to pay". Pure except for drawing the SVG.
import QRCode from "qrcode";

/**
 * What the QR holds: a link to the site's pay page with the shop code filled in (and an amount
 * for a fixed-price QR). A phone camera opens it; the customer still sees the fee and enters the
 * PIN, so the QR itself cannot take money. Only the shop code is in it, never a name or balance.
 */
export function qrPayload(origin: string, walletId: string, amount?: number): string {
  const url = new URL("/pay", origin);
  url.searchParams.set("to", `M-${walletId}`);
  if (amount) url.searchParams.set("amount", String(amount));
  return url.toString();
}

/** The QR as an SVG image (print it, or show it on the merchant screen). */
export function qrSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, { type: "svg", errorCorrectionLevel: "M", margin: 2, width: 320 });
}
