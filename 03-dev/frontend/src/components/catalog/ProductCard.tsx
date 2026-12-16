import Image from "next/image";
import Link from "next/link";
import { formatIDR } from "@/lib/format";
import type { Product } from "@/types/catalog";

export interface ProductCardProps {
  product: Product;
  showFirstDropBadge?: boolean;
}

export function ProductCard({ product, showFirstDropBadge = true }: ProductCardProps) {
  const primaryImage = product.images[0]?.imageUrl || "/images/editorial/p1_w001.png";
  const secondaryImage = product.images.length >= 2 ? product.images[1]?.imageUrl : null;
  const discountedPrice = Math.round(product.basePrice * 0.5);

  return (
    <article className="group flex flex-col border border-[var(--color-hairline)] bg-[var(--color-surface)] transition-colors hover:border-[var(--color-border-strong)]">
      <Link href={`/products/${encodeURIComponent(product.slug)}`} className="block">
        <div className="relative aspect-[3/4] w-full overflow-hidden rounded-none border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
          <Image
            src={primaryImage}
            alt={product.images[0]?.altText || product.name}
            fill
            sizes="(max-width: 768px) 50vw, 25vw"
            className={`object-cover transition-all duration-300 group-hover:scale-[1.02] ${
              secondaryImage ? "md:group-hover:opacity-0" : ""
            } ${product.isSoldOut ? "opacity-75 grayscale" : ""}`}
          />

          {secondaryImage ? (
            <Image
              src={secondaryImage}
              alt={product.images[1]?.altText || `${product.name} — Tampak Lain`}
              fill
              sizes="(max-width: 768px) 50vw, 25vw"
              className={`hidden md:block object-cover opacity-0 transition-all duration-300 group-hover:scale-[1.02] group-hover:opacity-100 ${
                product.isSoldOut ? "grayscale" : ""
              }`}
            />
          ) : null}

          <div className="absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5">
            {product.isSoldOut ? (
              <span className="rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-inverse)]">
                SOLD OUT
              </span>
            ) : showFirstDropBadge && product.isFirstDropEligible ? (
              <span className="rounded-[2px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2 py-0.5 font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] tabular-nums">
                FIRST DROP -50%
              </span>
            ) : null}
          </div>

          {product.images.length >= 2 ? (
            <div
              aria-label={`${product.images.length} foto produk`}
              className="absolute bottom-2.5 right-2.5 flex items-center gap-1 rounded-[2px] bg-[var(--color-surface)]/85 px-1.5 py-1 backdrop-blur-[2px]"
            >
              {product.images.slice(0, 5).map((img, idx) => (
                <span
                  key={img.id || idx}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === 0
                      ? "w-3 bg-[var(--color-ink)] md:group-hover:w-1.5 md:group-hover:bg-[var(--color-ink-muted)]"
                      : idx === 1
                        ? "w-1.5 bg-[var(--color-ink-muted)] md:group-hover:w-3 md:group-hover:bg-[var(--color-ink)]"
                        : "w-1.5 bg-[var(--color-ink-muted)]"
                  }`}
                />
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-[2px] border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--color-ink)]">
              {product.categoryName || "PUMVE"}
            </span>
            <span className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
              {product.gender === "MEN" ? "PRIA" : product.gender === "WOMEN" ? "WANITA" : "UNISEX"}
            </span>
          </div>

          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--color-ink)]">
            {product.name}
          </h3>

          <div className="flex flex-wrap items-baseline gap-2 pt-0.5 tabular-nums">
            {showFirstDropBadge && product.isFirstDropEligible && !product.isSoldOut ? (
              <>
                <span className="text-sm font-semibold text-[var(--color-ink)]">
                  {formatIDR(discountedPrice)}
                </span>
                <span className="text-xs text-[var(--color-ink-muted)] line-through">
                  {formatIDR(product.basePrice)}
                </span>
              </>
            ) : (
              <span className="text-sm font-semibold text-[var(--color-ink)]">
                {formatIDR(product.basePrice)}
              </span>
            )}
          </div>
        </div>
      </Link>
    </article>
  );
}
