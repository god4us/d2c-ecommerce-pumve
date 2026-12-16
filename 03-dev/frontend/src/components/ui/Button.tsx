"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "inverseOutline"
  | "danger"
  | "ghost";
export type ButtonSize = "standard" | "compact";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  loadingText?: string;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--color-accent-primary)] text-[var(--color-inverse)] border border-[var(--color-border-strong)] hover:bg-[var(--color-accent-primary-pressed)] disabled:bg-[var(--color-surface-muted)] disabled:text-[var(--color-ink-muted)] disabled:border-[var(--color-hairline)]",
  secondary:
    "bg-[var(--color-surface-muted)] text-[var(--color-ink)] border border-[var(--color-hairline)] hover:border-[var(--color-border-strong)] disabled:opacity-60",
  outline:
    "bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)] disabled:opacity-60",
  inverseOutline:
    "bg-transparent text-[#F4F2ED] border border-[#F4F2ED] hover:bg-[#F4F2ED] hover:text-[#0A0A0A] disabled:opacity-50",
  danger:
    "bg-[var(--color-surface)] text-[var(--color-danger-fg)] border border-[var(--color-danger-fg)] hover:bg-[var(--color-danger-bg)] disabled:opacity-60",
  ghost:
    "bg-transparent text-[var(--color-ink)] border border-transparent hover:bg-[var(--color-surface-muted)] disabled:opacity-50",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  standard: "h-11 px-5 text-xs",
  compact: "h-9 px-3.5 text-xs",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "standard",
      isLoading = false,
      loadingText,
      fullWidth = false,
      disabled,
      className = "",
      children,
      type = "button",
      ...rest
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || isLoading);

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isLoading}
        className={`inline-flex items-center justify-center gap-2 rounded-[2px] font-semibold uppercase tracking-[0.04em] transition-colors cursor-pointer disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${
          fullWidth ? "w-full" : ""
        } ${className}`.trim()}
        {...rest}
      >
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
            <span>{loadingText || "Memproses..."}</span>
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);

Button.displayName = "Button";
