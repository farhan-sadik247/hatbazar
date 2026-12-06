import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductView } from "@/frontend/components/shop/product-view";
import { Loading } from "@/frontend/components/ui/loading";

export const metadata: Metadata = { title: "Product" };

export default function BazarProductPage() {
  return (
    <Suspense fallback={<Loading label="Reading the product" />}>
      <ProductView store="market" />
    </Suspense>
  );
}
