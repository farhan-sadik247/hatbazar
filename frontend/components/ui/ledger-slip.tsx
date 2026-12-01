import { cn } from "@/frontend/lib/cn";
import { dateTime, tk, txnType } from "@/frontend/lib/format";

export type SlipLine = { account: string; name: string; debit: number; credit: number };

export type SlipProps = {
  txnId: string;
  type: string;
  status: string;
  occurredAt?: string | null;
  channel?: string | null;
  city?: string | null;
  lines: SlipLine[];
  totalDebit: number;
  totalCredit: number;
  balanced: boolean;
  /** Shown when nothing posted (held or refused). */
  note?: string;
  className?: string;
};

/** "খতিয়ান · Ledger slip": the posting exactly as the server returned it (DESIGN.md §3). */
export function LedgerSlip({ txnId, type, status, occurredAt, channel, city, lines, totalDebit, totalCredit, balanced, note, className }: SlipProps) {
  const meta = [txnType(type), occurredAt ? dateTime(occurredAt) : null, channel, city].filter(Boolean).join(", ");
  const held = status === "held";
  const posted = lines.length > 0;

  return (
    <figure className={cn("relative max-w-md motion-safe:animate-[slip-in_600ms_ease-out]", className)} aria-label={`Ledger slip ${txnId}`}>
      <div className="rounded-t-xl bg-surface">
        <div className="flex items-baseline justify-between rounded-t-xl bg-ink px-4 py-[11px] text-[13px] text-white">
          <span lang="bn" className="stretch-narrow text-base font-bold">
            খতিয়ান
          </span>
          <span>
            Ledger slip <span className="stretch-semi font-semibold tracking-[0.04em] text-haldi">{txnId}</span>
          </span>
        </div>
        <div className="px-4 pb-3.5 pt-3">
          <p className="mb-1.5 min-h-[58px] pr-[84px] text-[13px] text-ink-3">{meta}</p>
          {posted ? (
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  <th className="border-b-[1.5px] border-ink py-1.5 text-left font-semibold text-ink-2">Account</th>
                  <th className="border-b-[1.5px] border-ink py-1.5 pl-2.5 text-right font-semibold text-ink-2">Debit</th>
                  <th className="border-b-[1.5px] border-ink py-1.5 pl-2.5 text-right font-semibold text-ink-2">Credit</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td className="border-b border-dashed border-line py-[7px]">
                      {l.name}
                      <span className="stretch-semi block text-[11px] text-ink-3">{l.account}</span>
                    </td>
                    <td className="border-b border-dashed border-line py-[7px] pl-2.5 text-right whitespace-nowrap">{l.debit ? tk(l.debit) : ""}</td>
                    <td className="border-b border-dashed border-line py-[7px] pl-2.5 text-right whitespace-nowrap">{l.credit ? tk(l.credit) : ""}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <td className="border-t-[1.5px] border-ink py-[7px]">Total</td>
                  <td className="border-t-[1.5px] border-ink py-[7px] pl-2.5 text-right whitespace-nowrap">{tk(totalDebit)}</td>
                  <td className="border-t-[1.5px] border-ink py-[7px] pl-2.5 text-right whitespace-nowrap">{tk(totalCredit)}</td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <p className="rounded-lg bg-paper px-3 py-2.5 text-sm text-ink-2">{note ?? "Nothing posted."}</p>
          )}
        </div>
      </div>
      <svg aria-hidden className="block h-2.5 w-full" viewBox="0 0 200 10" preserveAspectRatio="none">
        <path d="M0 0H200V2L195 10L190 2L185 10L180 2L175 10L170 2L165 10L160 2L155 10L150 2L145 10L140 2L135 10L130 2L125 10L120 2L115 10L110 2L105 10L100 2L95 10L90 2L85 10L80 2L75 10L70 2L65 10L60 2L55 10L50 2L45 10L40 2L35 10L30 2L25 10L20 2L15 10L10 2L5 10L0 2Z" fill="var(--color-surface)" />
      </svg>

      {(posted && balanced) || held ? (
        <div
          className={cn(
            "absolute right-2.5 top-[38px] flex size-[78px] -rotate-[14deg] items-center justify-center rounded-full border-[3px] text-center leading-[1.05]",
            held ? "border-[#d39b2a] bg-[rgba(252,239,210,.7)] text-hold" : "border-haldi bg-[rgba(253,242,208,.6)] text-haldi-deep",
          )}
        >
          <span aria-hidden className={cn("absolute inset-1 rounded-full border", held ? "border-[#d39b2a]" : "border-haldi")} />
          <div>
            <b lang="bn" className="stretch-narrow block text-base font-extrabold">
              {held ? "আটকে" : "মিলেছে"}
            </b>
            <span className="text-[10px] font-semibold">{held ? "Held" : "Balanced"}</span>
          </div>
        </div>
      ) : null}
    </figure>
  );
}
