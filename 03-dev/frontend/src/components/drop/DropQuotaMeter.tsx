export interface DropQuotaMeterProps {
  maxQuota: number;
  remainingQuota: number;
  maxQtyPerUser?: number;
  inverted?: boolean;
}

export function DropQuotaMeter({
  maxQuota,
  remainingQuota,
  maxQtyPerUser = 1,
  inverted = false,
}: DropQuotaMeterProps) {
  const safeMax = Math.max(1, maxQuota);
  const safeRemaining = Math.min(safeMax, Math.max(0, remainingQuota));
  const claimedCount = safeMax - safeRemaining;

  return (
    <div
      className={`border px-4 py-3 ${
        inverted
          ? "border-[#262626] bg-[var(--color-nav-hover)] text-[var(--color-inverse)]"
          : "border-[var(--color-hairline)] bg-[var(--color-surface)] text-[var(--color-ink)]"
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-[0.04em] tabular-nums">
        {safeRemaining > 0
          ? `PROMO ${safeMax} PEMBELI TERCEPAT: DISKON 50% — SISA ${safeRemaining} DARI ${safeMax} SLOT • MAKS. ${maxQtyPerUser} PCS/AKUN`
          : `KUOTA PROMO ${safeMax} TERCEPAT HABIS (0/${safeMax} SLOT) — HARGA NORMAL BERLAKU`}
      </p>

      <div
        role="progressbar"
        aria-valuenow={claimedCount}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-label="Meteran kuota First-Drop 50%"
        className="mt-2.5 grid gap-2"
        style={{ gridTemplateColumns: `repeat(${safeMax}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: safeMax }).map((_, idx) => {
          const isClaimed = idx < claimedCount;
          return (
            <div
              key={idx}
              className={`h-2 w-full border ${
                isClaimed
                  ? "border-[var(--color-ink-muted)] bg-[var(--color-ink-muted)]"
                  : inverted
                  ? "border-[var(--color-inverse)] bg-[var(--color-inverse)]"
                  : "border-[var(--color-border-strong)] bg-[var(--color-surface)]"
              }`}
            />
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-xs tabular-nums">
        <span className={inverted ? "text-[#D4D4D4]" : "text-[var(--color-ink-muted)]"}>
          TERKLAIM: {claimedCount}/{safeMax} SLOT
        </span>
        <span className={inverted ? "text-[var(--color-inverse)]" : "text-[var(--color-ink)]"}>
          TERSISA: {safeRemaining} SLOT
        </span>
      </div>
    </div>
  );
}
