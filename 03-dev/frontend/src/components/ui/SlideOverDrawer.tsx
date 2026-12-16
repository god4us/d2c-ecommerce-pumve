"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export interface SlideOverDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  side?: "left" | "right";
  widthClass?: string;
  footer?: ReactNode;
  children: ReactNode;
}

export function SlideOverDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  side = "right",
  widthClass = "w-full max-w-[420px]",
  footer,
  children,
}: SlideOverDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sideClass =
    side === "left"
      ? "left-0 border-r border-[var(--color-border-strong)]"
      : "right-0 border-l border-[var(--color-border-strong)]";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--color-overlay-backdrop)]"
      />
      <aside
        className={`fixed top-0 bottom-0 ${sideClass} z-10 flex flex-col ${widthClass} bg-[var(--color-surface)] shadow-[var(--shadow-overlay)]`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--color-hairline)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1 text-xs text-[var(--color-ink-muted)]">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup laci"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-transparent text-[var(--color-ink)] hover:border-[var(--color-hairline)] hover:bg-[var(--color-surface-muted)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer ? (
          <div className="border-t border-[var(--color-hairline)] bg-[var(--color-surface)] px-5 py-4">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );
}
