import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cn } from "@/frontend/lib/cn";
import { Spinner } from "./loading";

type Variant = "primary" | "quiet" | "danger";
type Size = "md" | "sm";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-field font-semibold no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-55";
const VARIANT: Record<Variant, string> = {
  primary: "bg-neel-fill text-white hover:bg-neel-fill-deep",
  quiet: "border border-line bg-surface text-ink hover:bg-paper",
  danger: "border border-line bg-surface text-chili hover:bg-chili-wash",
};
const SIZE: Record<Size, string> = {
  md: "min-h-12 px-5 text-base",
  sm: "min-h-10 rounded-lg px-3.5 text-sm",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(BASE, VARIANT[variant], SIZE[size], extra);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and disables the button. */
  pending?: boolean;
  icon?: ReactNode;
};

/** The label names the action: "Send Tk 505", never "Submit" (DESIGN.md §5). */
export function Button({ variant = "primary", size = "md", pending, icon, className, children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || pending} aria-busy={pending || undefined} {...rest}>
      {pending ? <Spinner /> : icon}
      {children}
    </button>
  );
}

type LinkButtonProps = ComponentProps<typeof Link> & { variant?: Variant; size?: Size; icon?: ReactNode };

export function LinkButton({ variant = "primary", size = "md", icon, className, children, ...rest }: LinkButtonProps) {
  return (
    <Link className={cn(buttonClass(variant, size, className), variant === "primary" && "text-white")} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
