// Group 4: the Bazar catalogue's opening band, shown in place of the plain page header.
// Products have no photos, so the art is three stall boards (ProductSign). Escrow itself is
// explained once, in ShopGuide below, so this band only names the shop.

import { ArrowDown } from "lucide-react";
import { ProductSign } from "@/frontend/components/ui/product-sign";
import { BagButton } from "./bag-button";

const BOARDS = [
  { bn: "শাড়ি", seed: "saree", note: "Handloom" },
  { bn: "আম", seed: "mango", note: "Seasonal" },
  { bn: "শতরঞ্জি", seed: "shatranji", note: "Local craft" },
];

export function BazarHero() {
  return (
    <section aria-labelledby="bazar-title" className="mb-6 grid gap-6 rounded-card bg-neel-fill-deep p-6 text-white sm:p-8 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-center">
      <div className="min-w-0">
        <p className="mb-1 text-sm font-semibold text-[#c9cff3]">Group 4 · Hatbazar Bazar</p>
        <h1 id="bazar-title" className="text-[2.6rem] font-bold sm:text-5xl">
          Bazar
        </h1>
        <p className="mt-2 max-w-xl text-white/85">Local finds from independent weavers, growers and makers. Pick what you like, then check out once from your bag.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <BagButton store="market" />
          <a href="#bazar-products" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/35 px-3.5 text-sm font-semibold text-white no-underline hover:bg-white/10">
            <ArrowDown aria-hidden size={16} strokeWidth={1.75} />
            Browse products
          </a>
        </div>
      </div>
      <ul aria-hidden className="grid grid-cols-3 gap-3">
        {BOARDS.map((b) => (
          <li key={b.seed} className="text-center">
            <ProductSign bn={b.bn} seed={b.seed} />
            <span className="mt-1.5 block text-[13px] text-[#c9cff3]">{b.note}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
