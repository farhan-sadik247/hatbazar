"use client";

import { UserRound } from "lucide-react";
import { TEST_ACCOUNTS, TEST_PIN } from "@/frontend/lib/constants";
import { walletId } from "@/frontend/lib/format";

/** Fictional seeded accounts; a click fills the wallet id. Test money only. */
export function TestAccounts({ onPick }: { onPick: (walletId: string) => void }) {
  return (
    <aside className="rounded-[18px] border border-line bg-surface p-5">
      <h2 className="text-[19px] font-semibold">Test accounts</h2>
      <p className="mt-1 text-[13px] text-ink-3">
        All fictional. Every PIN is <b className="stretch-semi text-ink-2">{TEST_PIN}</b>. Pick one to fill the wallet id.
      </p>
      <ul className="mt-3">
        {TEST_ACCOUNTS.map((a) => (
          <li key={a.walletId} className="border-b border-line-soft last:border-b-0">
            <button type="button" onClick={() => onPick(a.walletId)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-paper">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-neel-wash text-neel">
                <UserRound size={18} strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{a.name}</span>
                <span className="block text-xs text-ink-3">
                  {a.role} · {a.note}
                </span>
              </span>
              <span className="stretch-semi text-sm font-semibold tracking-[0.04em] text-ink-2">{walletId(a.walletId)}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
