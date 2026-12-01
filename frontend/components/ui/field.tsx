"use client";

import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "@/frontend/lib/cn";

type Common = { label: ReactNode; hint?: ReactNode; error?: string; className?: string };

const BOX =
  "flex w-full items-center rounded-field border-[1.5px] bg-surface px-3.5 text-lg text-ink focus-within:border-neel focus-within:shadow-[0_0_0_3px_var(--color-neel-wash)]";

/** Label above, hint below, error below the hint; aria wired up (DESIGN.md §3 Input). */
function Shell({ id, label, hint, error, className, children }: Common & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-semibold">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-1.5 flex gap-1.5 text-[13px] font-medium text-chili">
          <CircleAlert aria-hidden size={15} strokeWidth={1.75} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

function describedBy(id: string, hint: unknown, error: unknown) {
  return [hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
}

type InputProps = Common & Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & { prefix?: ReactNode; big?: boolean };

export function Field({ label, hint, error, className, prefix, big, id: given, ...input }: InputProps) {
  const auto = useId();
  const id = given ?? auto;
  return (
    <Shell id={id} label={label} hint={hint} error={error} className={className}>
      <div className={cn(BOX, big ? "h-[60px] text-2xl font-semibold stretch-semi" : "h-[52px]", error ? "border-chili" : "border-line")}>
        {prefix && <span className="mr-2.5 font-semibold text-ink-3">{prefix}</span>}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          className="h-full w-full min-w-0 bg-transparent outline-none placeholder:font-normal placeholder:text-[#a3a6b8]"
          {...input}
        />
      </div>
    </Shell>
  );
}

/** Whole taka with a Tk prefix and a numeric keyboard. The value stays a string of digits. */
export function AmountField({ value, onChange, ...rest }: Omit<InputProps, "value" | "onChange" | "prefix" | "type"> & { value: string; onChange: (digits: string) => void }) {
  return (
    <Field
      {...rest}
      big
      prefix="Tk"
      inputMode="numeric"
      autoComplete="off"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 7))}
    />
  );
}

/** PIN entry: dots only, digits never echoed, numeric keyboard, never autofilled from history. */
export function PinField({ value, onChange, length = 5, ...rest }: Omit<InputProps, "value" | "onChange" | "type"> & { value: string; onChange: (digits: string) => void; length?: number }) {
  return (
    <Field
      {...rest}
      big
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={length}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, length))}
      className={cn("[&_input]:tracking-[0.5em]", rest.className)}
    />
  );
}

type SelectProps = Common & Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> & { options: { value: string; label: string }[] };

export function SelectField({ label, hint, error, className, options, id: given, ...select }: SelectProps) {
  const auto = useId();
  const id = given ?? auto;
  return (
    <Shell id={id} label={label} hint={hint} error={error} className={className}>
      <div className={cn(BOX, "h-[52px]", error ? "border-chili" : "border-line")}>
        <select id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)} className="h-full w-full bg-transparent outline-none" {...select}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </Shell>
  );
}

type AreaProps = Common & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className">;

export function TextArea({ label, hint, error, className, id: given, ...area }: AreaProps) {
  const auto = useId();
  const id = given ?? auto;
  return (
    <Shell id={id} label={label} hint={hint} error={error} className={className}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(
          "min-h-24 w-full rounded-field border-[1.5px] bg-surface px-3.5 py-3 text-base outline-none focus:border-neel focus:shadow-[0_0_0_3px_var(--color-neel-wash)]",
          error ? "border-chili" : "border-line",
        )}
        {...area}
      />
    </Shell>
  );
}

/** A tickbox with its label to the right. */
export function CheckField({ label, error, className, id: given, ...input }: Omit<Common, "hint"> & Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type">) {
  const auto = useId();
  const id = given ?? auto;
  return (
    <div className={className}>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-[15px]">
        <input id={id} type="checkbox" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} className="mt-1 size-5 shrink-0 accent-neel" {...input} />
        <span>{label}</span>
      </label>
      {error && (
        <p id={`${id}-err`} className="mt-1.5 flex gap-1.5 text-[13px] font-medium text-chili">
          <CircleAlert aria-hidden size={15} strokeWidth={1.75} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
