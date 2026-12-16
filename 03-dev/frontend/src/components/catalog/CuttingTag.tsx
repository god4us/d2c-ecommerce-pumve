import type { CuttingType } from "@/types/catalog";

export interface CuttingTagProps {
  cuttingType: CuttingType;
  inverted?: boolean;
}

export function CuttingTag({ cuttingType, inverted = false }: CuttingTagProps) {
  return (
    <span
      className={`inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono text-xs font-medium uppercase tracking-[0.04em] ${
        inverted
          ? "border-[var(--color-border-strong)] bg-[var(--color-ink)] text-[var(--color-inverse)]"
          : "border-[var(--color-hairline)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]"
      }`}
    >
      {cuttingType}
    </span>
  );
}
