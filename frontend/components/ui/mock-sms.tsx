import { MessageSquareText } from "lucide-react";

/** The one-time code the server would have sent by SMS (test money has no SMS). */
export function MockSms({ code, to }: { code: string; to?: string }) {
  return (
    <div role="status" className="max-w-sm rounded-[18px] rounded-tl-md bg-ink-fill px-4 py-3 text-white">
      <p className="flex items-center gap-1.5 text-xs text-[#c9cff3]">
        <MessageSquareText aria-hidden size={16} strokeWidth={1.75} />
        SMS{to ? ` to ${to}` : ""}
      </p>
      <p className="mt-1">
        Your Hatbazar code is <b className="stretch-semi text-2xl tracking-[0.15em] text-haldi">{code}</b>
      </p>
      <p className="mt-1.5 text-xs text-[#c9cff3]">Shown here because test money has no SMS.</p>
    </div>
  );
}
