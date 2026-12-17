"use client";

import { forwardRef, useId, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, id, type, className = "", ...rest }, ref) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const hasError = Boolean(error);
    const isPasswordField = type === "password";
    const [showPassword, setShowPassword] = useState(false);

    const resolvedType = isPasswordField ? (showPassword ? "text" : "password") : type;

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
        <div className="relative w-full">
          <input
            ref={ref}
            id={inputId}
            type={resolvedType}
            aria-invalid={hasError}
            className={`h-11 w-full rounded-[4px] border bg-[var(--color-surface)] px-3.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:outline-none transition-colors ${
              isPasswordField ? "pr-11" : ""
            } ${
              hasError
                ? "border-[var(--color-danger-fg)] bg-[var(--color-danger-bg)]/30"
                : "border-[var(--color-control-border)] focus:border-[var(--color-border-strong)]"
            } disabled:bg-[var(--color-surface-muted)] disabled:text-[var(--color-ink-muted)] ${className}`.trim()}
            {...rest}
          />
          {isPasswordField ? (
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-[2px] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] focus:outline-none cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          ) : null}
        </div>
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
