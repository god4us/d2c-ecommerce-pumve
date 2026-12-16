"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { formatCountdown, formatIDR } from "@/lib/format";

export function UnpaidOrderTopStrip() {
  const { isAdmin } = useAuth();
  const { latestPendingOrder } = useCart();
  const [remainingMs, setRemainingMs] = useState<number>(0);

  useEffect(() => {
    if (!latestPendingOrder?.expiresAt) {
      return;
    }
    const expiresMs = new Date(latestPendingOrder.expiresAt).getTime();
    const tick = () => {
      setRemainingMs(Math.max(0, expiresMs - Date.now()));
    };
    const initTimer = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [latestPendingOrder?.expiresAt]);

  if (isAdmin || !latestPendingOrder?.expiresAt || remainingMs <= 0) return null;

  const countdown = formatCountdown(remainingMs);

  return (
    <div className="w-full bg-[var(--color-nav-bg)] text-[var(--color-nav-text)]">
      <div className="mx-auto flex min-h-[40px] w-full max-w-[1280px] items-center justify-between gap-3 px-4 py-1.5 md:px-6">
        <p className="font-mono text-xs tabular-nums truncate">
          Tagihan {formatIDR(latestPendingOrder.totalAmount)} menunggu pembayaran — Selesaikan dalam{" "}
          <span className="font-semibold">{countdown.shortFormatted}</span>
        </p>
        <Link
          href={`/orders/${encodeURIComponent(latestPendingOrder.orderCode)}?state=pending`}
          className="shrink-0 rounded-[2px] bg-[var(--color-surface)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          Bayar Sekarang
        </Link>
      </div>
    </div>
  );
}
