import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Hourglass, Info } from "lucide-react";
import { cn } from "@/frontend/lib/cn";
import type { ApiFailure } from "@/frontend/lib/api";

type Tone = "ok" | "error" | "hold" | "info";

const TONE: Record<Tone, string> = {
  ok: "bg-leaf-wash text-leaf",
  error: "bg-chili-wash text-chili",
  hold: "bg-hold-wash text-hold",
  info: "bg-neel-wash text-neel-deep",
};
const ICON: Record<Tone, typeof Info> = { ok: CircleCheck, error: CircleAlert, hold: Hourglass, info: Info };

/** A tinted message. Errors use role="alert", everything else role="status" (DESIGN.md §6). */
export function Notice({ tone = "info", title, children, className }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string }) {
  const Icon = ICON[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex items-start gap-2.5 rounded-field px-3.5 py-3 text-sm font-medium", TONE[tone], className)}>
      <Icon aria-hidden size={18} strokeWidth={1.75} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5 font-normal" : undefined}>{children}</div>}
      </div>
    </div>
  );
}

/**
 * The server's error at the top of a form: its `message`. Field errors go under each input
 * (see <Field error={failure.fields.x}>). 401 gets a sign-in link.
 */
export function ErrorNotice({ error, className }: { error: ApiFailure | null | undefined; className?: string }) {
  if (!error) return null;
  return (
    <Notice tone="error" className={className}>
      {error.message}
      {error.status === 401 && error.code === "unauthenticated" && (
        <>
          {" "}
          <a href="/login" className="font-semibold text-chili underline">
            Sign in
          </a>
        </>
      )}
    </Notice>
  );
}
