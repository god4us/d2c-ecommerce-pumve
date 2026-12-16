"use client";

import { forwardRef, useId, type InputHTMLAttributes } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, id, className = "", ...rest }, ref) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const hasError = Boolean(error);

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label ? (
          <label
            htmlFor={inputId}
            className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
          >
            {label}
          </label>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={hasError}
          className={`h-11 w-full rounded-[4px] border bg-[var(--color-surface)] px-3.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:outline-none transition-colors ${
            hasError
              ? "border-[var(--color-danger-fg)] bg-[var(--color-danger-bg)]/30"
              : "border-[var(--color-control-border)] focus:border-[var(--color-border-strong)]"
          } disabled:bg-[var(--color-surface-muted)] disabled:text-[var(--color-ink-muted)] ${className}`.trim()}
          {...rest}
        />
        {hasError ? (
          <p role="alert" className="text-xs font-medium text-[var(--color-danger-fg)]">
            {error}
          </p>
        ) : helperText ? (
          <p className="text-xs text-[var(--color-ink-muted)]">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = "Input";
