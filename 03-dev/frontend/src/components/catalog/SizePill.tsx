"use client";

import type { SizeCode } from "@/types/catalog";

export interface SizePillProps {
  size: SizeCode;
  stockQty: number;
  selected?: boolean;
  onSelect?: (size: SizeCode) => void;
}

export function SizePill({ size, stockQty, selected = false, onSelect }: SizePillProps) {
  const isOut = stockQty <= 0;

  return (
    <button
      type="button"
      disabled={isOut}
      aria-pressed={selected}
      onClick={() => {
        if (!isOut && onSelect) onSelect(size);
      }}
      title={isOut ? `Ukuran ${size} habis` : `Ukuran ${size} (${stockQty} pcs tersedia)`}
      className={`inline-flex h-11 min-w-[48px] items-center justify-center rounded-[2px] border px-3 text-xs font-semibold uppercase tracking-[0.04em] tabular-nums transition-colors ${
        isOut
          ? "border-[var(--color-hairline)] bg-[var(--color-surface-muted)] text-[var(--color-ink-muted)] line-through opacity-60 cursor-not-allowed"
          : selected
          ? "border-[var(--color-border-strong)] bg-[var(--color-ink)] text-[var(--color-inverse)] cursor-pointer"
          : "border-[var(--color-control-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-border-strong)] cursor-pointer"
      }`}
    >
      {size}
    </button>
  );
}
