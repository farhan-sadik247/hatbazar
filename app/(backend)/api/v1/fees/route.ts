import { merchantFeeSheet } from "@/backend/lib/merchant/fees";
import { shopFeeSheet } from "@/backend/lib/shop/fees";
import { walletFeeSheet } from "@/backend/lib/wallet/fees";
import { WALLET_LIMITS, WALLET_RULES } from "@/backend/lib/wallet/rules";

// GET /api/v1/fees — every product's fees, limits and fraud rules, as data. No sign-in needed.
// The numbers come from the same files the payments use, so the fee page cannot drift from the charge.
// Groups 2–4: add your product's sheet to `products` (one line each) when it exists.
export function GET() {
  return Response.json({
    brand: "Hatbazar",
    test_money: true,
    currency: "BDT, whole taka",
    products: {
      wallet: walletFeeSheet(WALLET_LIMITS, WALLET_RULES),
      merchant: merchantFeeSheet(),
      shop_and_bazar: shopFeeSheet(),
    },
  });
}
