"use client";

// The wordmark at the left of the header. On the HatPay pages (the wallet, payments,
// transactions, the agent and merchant desks) it reads "HatPay by Hatbazar"; everywhere else
// (landing, Store, Bazar, orders, seller and ops desks) it is the Hatbazar wordmark.
// Reads the URL, so it sits in its own Suspense; the fallback is the Hatbazar wordmark.

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const HATPAY_ROOTS = ["/wallet", "/pay", "/txn", "/agent", "/merchant"];

export function isHatPayPath(path: string): boolean {
  return HATPAY_ROOTS.some((r) => path === r || path.startsWith(r + "/"));
}

const UNDERLINE = "relative stretch-narrow text-[1.6rem] font-bold leading-none after:absolute after:inset-x-0 after:-bottom-[5px] after:h-1 after:rounded-sm after:bg-haldi";

export function HeaderBrand() {
  return (
    <Suspense fallback={<Hatbazar />}>
      <ByPath />
    </Suspense>
  );
}

function ByPath() {
  return isHatPayPath(usePathname()) ? <HatPay /> : <Hatbazar />;
}

function Hatbazar() {
  return (
    <Link href="/" aria-label="Hatbazar home" className="flex items-baseline gap-2 text-ink no-underline">
      <span lang="bn" className={UNDERLINE}>
        হাটবাজার
      </span>
      <span className="hidden text-[0.95rem] font-semibold text-ink-2 sm:inline">Hatbazar</span>
    </Link>
  );
}

function HatPay() {
  return (
    <Link href="/" aria-label="HatPay by Hatbazar, home" className="flex items-baseline gap-2 text-ink no-underline">
      <span className={UNDERLINE}>
        Hat<span className="text-neel">Pay</span>
      </span>
      <span className="hidden text-[0.95rem] font-semibold text-ink-2 sm:inline">by Hatbazar</span>
    </Link>
  );
}
