"use client";

import { useEffect, useState } from "react";
import { formatCountdown } from "@/lib/format";

export interface FirstDropCountdownProps {
  targetAt: string;
  serverTime: string;
  label?: string;
  inverted?: boolean;
}

export function FirstDropCountdown({
  targetAt,
  serverTime,
  label = "Berakhir Dalam",
  inverted = false,
}: FirstDropCountdownProps) {
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    const targetMs = new Date(targetAt).getTime();
    const serverMs = new Date(serverTime).getTime();
    return Math.max(0, targetMs - serverMs);
  });

  useEffect(() => {
    const serverMs = new Date(serverTime).getTime();
    const clientAnchor = Date.now();
    const offset = serverMs - clientAnchor;
    const targetMs = new Date(targetAt).getTime();

    const tick = () => {
      const estimatedServerNow = Date.now() + offset;
      setRemainingMs(Math.max(0, targetMs - estimatedServerNow));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [targetAt, serverTime]);

  const parts = formatCountdown(remainingMs);

  return (
    <div
      className={`border px-4 py-3 ${
        inverted
          ? "border-[#262626] bg-[var(--color-nav-hover)] text-[var(--color-inverse)]"
          : "border-[var(--color-hairline)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs uppercase tracking-[0.04em]">
        <span className={inverted ? "text-[#D4D4D4]" : "text-[var(--color-ink-muted)]"}>
          {label}
        </span>
        <span className="font-mono text-xs text-[var(--color-ink-muted)]">WIB</span>
      </div>
      <p className="font-metric-mono mt-1.5 tabular-nums">{parts.formatted}</p>
    </div>
  );
}
