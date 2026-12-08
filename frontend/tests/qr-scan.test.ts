import { describe, expect, it } from "vitest";
import { parseShopQr } from "@/frontend/lib/qr-scan";

describe("parseShopQr: what a scanned shop QR fills in", () => {
  it("reads the link a shop's QR holds", () => {
    expect(parseShopQr("https://hatbazar-bd.vercel.app/pay?to=M-01911000001")).toEqual({ to: "M-01911000001", amount: "" });
    expect(parseShopQr("http://localhost:3000/pay?to=M-01911000001&amount=120")).toEqual({ to: "M-01911000001", amount: "120" });
    expect(parseShopQr("https://hatbazar-bd.vercel.app/pay/?to=m-01911000001&amount=0120")).toEqual({ to: "M-01911000001", amount: "120" });
  });

  it("reads a plain shop code", () => {
    expect(parseShopQr("  M-01911000001 ")).toEqual({ to: "M-01911000001", amount: "" });
  });

  it("drops an amount that is not whole taka", () => {
    for (const amount of ["0", "-5", "12.5", "1e3", "12345678", "abc", ""]) {
      expect(parseShopQr(`https://x.test/pay?to=M-01911000001&amount=${amount}`)).toEqual({ to: "M-01911000001", amount: "" });
    }
  });

  it("refuses anything that is not a shop QR", () => {
    for (const bad of [
      "",
      "hello",
      "01911000001",
      "A-01811000001",
      "M-0191100000",
      "M-019110000012",
      "https://x.test/pay?to=A-01811000001",
      "https://x.test/pay?to=01911000001",
      "https://x.test/other?to=M-01911000001",
      "https://x.test/pay/send?to=M-01911000001",
      "javascript:alert(1)//pay?to=M-01911000001",
      "WIFI:S:shop;T:WPA;P:secret;;",
      `https://x.test/pay?to=M-01911000001&pad=${"a".repeat(600)}`,
    ]) {
      expect(parseShopQr(bad)).toBeNull();
    }
  });
});
