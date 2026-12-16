"use client";

import { useState } from "react";
import { Check, Copy, Truck } from "lucide-react";
import { formatDateWIB } from "@/lib/format";
import type { OrderTracking } from "@/types/order";

export interface BiteshipTrackingStepperProps {
  tracking: OrderTracking;
}

export function BiteshipTrackingStepper({ tracking }: BiteshipTrackingStepperProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!tracking.trackingNumber || tracking.trackingNumber === "-") return;
    try {
      await navigator.clipboard.writeText(tracking.trackingNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission failures gracefully
    }
  };

  return (
    <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-hairline)] pb-4">
        <div className="flex items-center gap-2.5">
          <Truck className="h-4 w-4 text-[var(--color-ink)]" strokeWidth={1.5} aria-hidden="true" />
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] tabular-nums">
            RESI BITESHIP: {tracking.courierCompany.toUpperCase()} • {tracking.trackingNumber}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] hover:border-[var(--color-border-strong)] cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--color-success-fg)]" strokeWidth={1.5} />
              <span>TERSALIN</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>SALIN RESI</span>
            </>
          )}
        </button>
      </div>

      <ol className="mt-4 flex flex-col gap-4">
        {tracking.history.map((item, idx) => {
          const isLatest = idx === 0;
          return (
            <li key={`${item.updatedAt}-${idx}`} className="flex items-start gap-3">
              <span
                className={`mt-1.5 h-2.5 w-2.5 shrink-0 border ${
                  isLatest
                    ? "border-[var(--color-border-strong)] bg-[var(--color-ink)]"
                    : "border-[var(--color-control-border)] bg-[var(--color-surface)]"
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--color-ink)]">{item.note}</p>
                <p className="mt-0.5 font-mono text-xs text-[var(--color-ink-muted)] tabular-nums">
                  {formatDateWIB(item.updatedAt)}
                  {item.location ? ` • ${item.location}` : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
