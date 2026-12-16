"use client";

import Image from "next/image";
import Link from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";
import { formatIDR } from "@/lib/format";
import type { CartItem } from "@/types/cart";

export interface CartLineItemProps {
  item: CartItem;
  disabled?: boolean;
  onUpdateQty: (itemId: string, nextQty: number) => void;
  onRemove: (itemId: string) => void;
}

export function CartLineItem({
  item,
  disabled = false,
  onUpdateQty,
  onRemove,
}: CartLineItemProps) {
  const canDecrease = item.quantity > 1 && !disabled;
  const canIncrease = item.quantity < item.stockQty && !disabled;

  return (
    <div className="flex gap-3.5 border-b border-[var(--color-hairline)] py-4 last:border-b-0">
      <Link
        href={`/products/${encodeURIComponent(item.productSlug)}`}
        className="relative h-24 w-[72px] shrink-0 overflow-hidden border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]"
      >
        <Image
          src={item.imageUrl}
          alt={item.productName}
          fill
          sizes="72px"
          className="object-cover"
        />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              href={`/products/${encodeURIComponent(item.productSlug)}`}
              className="line-clamp-2 text-sm font-semibold text-[var(--color-ink)] hover:underline"
            >
              {item.productName}
            </Link>
            <p className="mt-1 font-mono text-xs uppercase text-[var(--color-ink-muted)] tabular-nums">
              UKURAN {item.size} • STOK {item.stockQty}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center border border-[var(--color-control-border)] bg-[var(--color-surface)]">
            <button
              type="button"
              disabled={!canDecrease}
              onClick={() => onUpdateQty(item.productVariantId, item.quantity - 1)}
              aria-label={`Kurangi jumlah ${item.productName}`}
              className="inline-flex h-8 w-8 items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
            <span className="min-w-[28px] text-center font-mono text-xs font-semibold text-[var(--color-ink)] tabular-nums">
              {item.quantity}
            </span>
            <button
              type="button"
              disabled={!canIncrease}
              onClick={() => onUpdateQty(item.productVariantId, item.quantity + 1)}
              aria-label={`Tambah jumlah ${item.productName}`}
              className="inline-flex h-8 w-8 items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>

          <div className="flex items-center gap-3">
            <span className="whitespace-nowrap shrink-0 text-sm font-semibold text-[var(--color-ink)] tabular-nums">
              {formatIDR(item.unitPrice * item.quantity)}
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onRemove(item.productVariantId)}
              aria-label={`Hapus ${item.productName}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-ink-muted)] hover:text-[var(--color-danger-fg)] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Hapus</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
