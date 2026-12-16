import { formatIDR } from "@/lib/format";

export interface OrderSummaryPanelProps {
  subtotalAmount: number;
  discountAmount: number;
  shippingCost?: number | null;
  totalWeightGram?: number;
  promoApplied?: boolean;
  onPromoPreviewClick?: () => void;
}

export function OrderSummaryPanel({
  subtotalAmount,
  discountAmount,
  shippingCost = null,
  totalWeightGram,
  promoApplied = discountAmount > 0,
  onPromoPreviewClick,
}: OrderSummaryPanelProps) {
  const shipping = shippingCost ?? 0;
  const totalAmount = Math.max(0, subtotalAmount - discountAmount + shipping);

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--color-hairline)] pt-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[var(--color-ink-secondary)]">Subtotal Produk</span>
        <span className="whitespace-nowrap shrink-0 font-semibold text-[var(--color-ink)] tabular-nums">
          {formatIDR(subtotalAmount)}
        </span>
      </div>

      {promoApplied && discountAmount > 0 ? (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onPromoPreviewClick}
            className="text-left text-[var(--color-success-fg)] font-medium hover:underline cursor-pointer"
          >
            Promo First-Drop 50% (Otomatis • Maks. 1 pcs)
          </button>
          <span className="whitespace-nowrap shrink-0 font-semibold text-[var(--color-success-fg)] tabular-nums">
            {formatIDR(-discountAmount)}
          </span>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <span className="text-[var(--color-ink-secondary)]">
          Ongkos Kirim{totalWeightGram ? ` (${totalWeightGram}g)` : ""}
        </span>
        <span className="whitespace-nowrap shrink-0 font-semibold text-[var(--color-ink)] tabular-nums">
          {shippingCost === null ? "Dihitung di checkout" : formatIDR(shipping)}
        </span>
      </div>

      <div className="mt-1 flex items-center justify-between gap-2 border-t border-[var(--color-hairline)] pt-3">
        <span className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
          TOTAL PEMBAYARAN
        </span>
        <span className="whitespace-nowrap shrink-0 text-lg font-bold text-[var(--color-ink)] tabular-nums">
          {formatIDR(totalAmount)}
        </span>
      </div>
    </div>
  );
}
