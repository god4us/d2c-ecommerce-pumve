"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronDown, Minus, Plus, Ruler, Truck } from "lucide-react";
import { SizePill } from "@/components/catalog/SizePill";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { StickyMobileBar } from "@/components/layout/StickyMobileBar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatIDR } from "@/lib/format";
import { catalogService } from "@/services/catalogService";
import { ApiError } from "@/types/api";
import type { Product, SizeCode } from "@/types/catalog";

export default function ProductDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params?.slug === "string" ? params.slug : "";

  const { isAdmin } = useAuth();
  const { addItem } = useCart();
  const { openOverlay } = useOverlay();

  const [product, setProduct] = useState<Product | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState<SizeCode | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const [cartFeedback, setCartFeedback] = useState("");
  const [openAccordion, setOpenAccordion] = useState<"spec" | "shipping" | null>("spec");

  const loadProduct = useCallback(async () => {
    if (!slug) return;
    setIsLoading(true);
    setError("");
    setErrorStatus(null);
    try {
      const res = await catalogService.getProductBySlug(slug);
      const safeImages = Array.isArray(res.images) ? res.images : [];
      const safeVariants = Array.isArray(res.variants) ? res.variants : [];
      setProduct({
        ...res,
        images: safeImages,
        variants: safeVariants,
        sizeChart: Array.isArray(res.sizeChart) ? res.sizeChart : [],
      });
      const firstInStock = safeVariants.find((v) => v.stockQty > 0);
      setSelectedSize(firstInStock?.size ?? null);
      setQuantity(1);
      setActiveImageIdx(0);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorStatus(err.status);
        setError(err.message);
      } else {
        setErrorStatus(500);
        setError("Terjadi kendala saat memuat detail produk. Silakan coba lagi.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadProduct();
    }, 0);
    return () => clearTimeout(t);
  }, [loadProduct]);

  const selectedVariant = product?.variants.find((v) => v.size === selectedSize) ?? null;
  const maxQty = selectedVariant ? Math.max(1, selectedVariant.stockQty) : 1;
  const unitPrice = selectedVariant?.priceOverride ?? product?.basePrice ?? 0;

  const handleSelectSize = (sz: SizeCode) => {
    setSelectedSize(sz);
    setQuantity(1);
    setCartFeedback("");
  };

  const handleAddToCart = async () => {
    if (!product || product.isSoldOut) return;
    if (!selectedVariant || selectedVariant.stockQty <= 0) {
      setCartFeedback("Pilih ukuran yang tersedia terlebih dahulu.");
      return;
    }

    setIsAdding(true);
    setCartFeedback("");
    try {
      await addItem(selectedVariant.id, quantity);
      openOverlay("OV01");
    } catch (err) {
      setCartFeedback(err instanceof Error ? err.message : "Gagal menambahkan item.");
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)] pb-24 md:pb-0">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/products" />

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 md:px-6 md:py-10">
        {isLoading ? (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="aspect-[3/4] animate-pulse bg-[var(--color-surface-muted)] md:col-span-7" />
            <div className="h-96 animate-pulse bg-[var(--color-surface-muted)] md:col-span-5" />
          </div>
        ) : error || !product ? (
          errorStatus === 404 ? (
            <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
              <p className="font-mono text-xs uppercase text-[var(--color-danger-fg)]">
                Artikel Tidak Tersedia
              </p>
              <h1 className="font-display-section mt-2 text-[var(--color-ink)]">
                Produk tidak ditemukan atau sudah diarsipkan.
              </h1>
              <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
                {error || "Silakan jelajahi artikel terbaru kami di halaman katalog."}
              </p>
              <div className="mt-5 flex justify-center gap-3">
                <Link href="/catalog">
                  <Button variant="primary">KEMBALI KE KATALOG</Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
              <p className="font-mono text-xs uppercase text-[var(--color-danger-fg)]">
                Gagal Memuat Produk
              </p>
              <h1 className="font-display-section mt-2 text-[var(--color-ink)]">
                Koneksi ke server sedang terganggu.
              </h1>
              <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
                {error || "Silakan coba muat ulang halaman ini beberapa saat lagi."}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Button type="button" variant="primary" onClick={() => void loadProduct()}>
                  COBA LAGI
                </Button>
                <Link href="/catalog">
                  <Button variant="outline">KEMBALI KE KATALOG</Button>
                </Link>
              </div>
            </div>
          )
        ) : (
          <>
            {/* Breadcrumb */}
            <nav
              aria-label="Breadcrumb"
              className="mb-5 flex flex-wrap items-center gap-2 font-mono text-xs uppercase text-[var(--color-ink-muted)]"
            >
              <Link href="/catalog" className="hover:text-[var(--color-ink)]">
                KATALOG
              </Link>
              <span>/</span>
              <Link
                href={`/catalog?category=${encodeURIComponent(product.categorySlug)}`}
                className="hover:text-[var(--color-ink)]"
              >
                {product.categoryName}
              </Link>
              <span>/</span>
              <Link
                href={`/catalog?gender=${encodeURIComponent(product.gender)}`}
                className="hover:text-[var(--color-ink)]"
              >
                {product.gender}
              </Link>
            </nav>

            {/* Desktop Split-View (60% Gallery / 40% Sticky Panel) */}
            <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
              {/* Left: Gallery */}
              <div className="md:col-span-7">
                {/* Mobile primary + thumbnails */}
                <div className="md:hidden">
                  <div className="relative aspect-[3/4] w-full overflow-hidden border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
                    <Image
                      src={
                        product.images[activeImageIdx]?.imageUrl || "/images/editorial/p1_w001.png"
                      }
                      alt={product.images[activeImageIdx]?.altText || product.name}
                      fill
                      priority
                      sizes="100vw"
                      className={`object-cover ${product.isSoldOut ? "opacity-75 grayscale" : ""}`}
                    />
                  </div>
                  {product.images.length > 1 ? (
                    <div className="mt-3 flex gap-2 overflow-x-auto">
                      {product.images.map((img, i) => (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => setActiveImageIdx(i)}
                          className={`relative h-20 w-16 shrink-0 border ${
                            i === activeImageIdx
                              ? "border-[var(--color-border-strong)]"
                              : "border-[var(--color-hairline)] opacity-70"
                          }`}
                        >
                          <Image
                            src={img.imageUrl}
                            alt={img.altText}
                            fill
                            sizes="64px"
                            className="object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Desktop: Active viewer + thumbnail switcher when >1 photo, showing up to 5 photos */}
                <div className="hidden md:flex md:flex-col md:gap-4">
                  {product.images.length > 1 ? (
                    <div className="grid grid-cols-12 gap-3">
                      <div className="col-span-2 flex flex-col gap-2.5">
                        {product.images.slice(0, 5).map((img, idx) => (
                          <button
                            key={img.id || idx}
                            type="button"
                            aria-label={`Lihat foto ${idx + 1}`}
                            onClick={() => setActiveImageIdx(idx)}
                            className={`relative aspect-[3/4] w-full overflow-hidden border transition-opacity cursor-pointer ${
                              idx === activeImageIdx
                                ? "border-[var(--color-border-strong)] opacity-100"
                                : "border-[var(--color-hairline)] opacity-60 hover:opacity-100"
                            }`}
                          >
                            <Image
                              src={img.imageUrl}
                              alt={img.altText || `${product.name} ${idx + 1}`}
                              fill
                              sizes="120px"
                              className="object-cover"
                            />
                          </button>
                        ))}
                      </div>
                      <div className="col-span-10">
                        <div className="relative aspect-[3/4] w-full overflow-hidden border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
                          <Image
                            src={
                              product.images[activeImageIdx]?.imageUrl ||
                              product.images[0]?.imageUrl ||
                              "/images/editorial/p1_w001.png"
                            }
                            alt={product.images[activeImageIdx]?.altText || product.name}
                            fill
                            priority
                            sizes="48vw"
                            className={`object-cover ${product.isSoldOut ? "opacity-75 grayscale" : ""}`}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-none border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
                      <Image
                        src={product.images[0]?.imageUrl || "/images/editorial/p1_w001.png"}
                        alt={product.images[0]?.altText || product.name}
                        fill
                        priority
                        sizes="58vw"
                        className={`object-cover ${product.isSoldOut ? "opacity-75 grayscale" : ""}`}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Sticky Product Panel */}
              <div className="md:col-span-5">
                <div className="md:sticky md:top-[84px] flex flex-col gap-5 border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5 md:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-[2px] border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--color-ink)]">
                      {product.categoryName}
                    </span>
                    <span className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
                      {product.gender === "MEN"
                        ? "PRIA"
                        : product.gender === "WOMEN"
                          ? "WANITA"
                          : "UNISEX"}{" "}
                      • {product.weightGram}g
                    </span>
                  </div>

                  <div>
                    <h1 className="font-display-section text-[var(--color-ink)]">{product.name}</h1>
                    <p className="mt-3 text-xl font-bold text-[var(--color-ink)] tabular-nums">
                      {formatIDR(unitPrice)}
                    </p>
                  </div>

                  {product.isFirstDropEligible && !product.isSoldOut ? (
                    <div className="border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-3 text-xs">
                      <p className="font-mono font-semibold uppercase text-[var(--color-ink)]">
                        FIRST-DROP 50% ELIGIBLE
                      </p>
                      <p className="mt-1 text-[var(--color-ink-secondary)] tabular-nums">
                        Estimasi harga promo:{" "}
                        <strong className="text-[var(--color-ink)]">
                          {formatIDR(Math.round(unitPrice * 0.5))}
                        </strong>{" "}
                        (otomatis di checkout selama kuota 3 tercepat masih tersedia, maks. 1
                        pcs/akun).
                      </p>
                    </div>
                  ) : null}

                  <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
                    {product.description}
                  </p>

                  {/* Size Selection */}
                  <div className="border-t border-[var(--color-hairline)] pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
                        Pilih Ukuran {selectedVariant ? `(Stok tersedia: ${selectedVariant.stockQty})` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          openOverlay("OV03", {
                            productName: product.name,
                            categorySlug: product.categorySlug,
                            sizeChart: product.sizeChart,
                            sizeChartTemplate: product.sizeChartTemplate,
                          })
                        }
                        className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase underline underline-offset-4 text-[var(--color-ink)] cursor-pointer"
                      >
                        <Ruler className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>Size Chart (cm)</span>
                      </button>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {product.variants.map((v) => (
                        <SizePill
                          key={v.id}
                          size={v.size}
                          stockQty={v.stockQty}
                          selected={selectedSize === v.size}
                          onSelect={handleSelectSize}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Quantity & Add to Bag (Desktop) — locked in Admin Preview */}
                  {isAdmin ? (
                    <div className="flex flex-col gap-3 border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-4">
                      <p className="font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
                        MODE PRATINJAU ADMIN
                      </p>
                      <p className="text-xs text-[var(--color-ink-secondary)]">
                        Akun Admin hanya untuk pratinjau katalog &amp; pengelolaan stok. Transaksi
                        belanja dibatasi untuk akun pelanggan.
                      </p>
                      <Link href="/admin/products">
                        <Button type="button" variant="primary" fullWidth>
                          MODE PRATINJAU ADMIN — KELOLA DI PANEL
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-mono text-xs font-semibold uppercase text-[var(--color-ink)]">
                          KUANTITAS
                        </span>
                        <div className="inline-flex h-11 items-center border border-[var(--color-control-border)]">
                          <button
                            type="button"
                            aria-label="Kurangi jumlah"
                            disabled={quantity <= 1 || product.isSoldOut}
                            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                            className="inline-flex h-full w-10 items-center justify-center disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                          <span className="w-10 text-center font-mono text-sm font-semibold tabular-nums">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Tambah jumlah"
                            disabled={quantity >= maxQty || product.isSoldOut || !selectedVariant}
                            onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                            className="inline-flex h-full w-10 items-center justify-center disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>

                      {cartFeedback ? (
                        <p role="alert" className="text-xs font-medium text-[var(--color-danger-fg)]">
                          {cartFeedback}
                        </p>
                      ) : null}

                      <Button
                        type="button"
                        variant="primary"
                        fullWidth
                        disabled={product.isSoldOut || !selectedVariant || selectedVariant.stockQty <= 0}
                        isLoading={isAdding}
                        onClick={() => void handleAddToCart()}
                        className="hidden md:inline-flex"
                      >
                        {product.isSoldOut
                          ? "SOLD OUT"
                          : !selectedVariant
                          ? "PILIH UKURAN"
                          : "TAMBAH KE KERANJANG"}
                      </Button>
                    </div>
                  )}

                  {/* Accordions: Spesifikasi & Pengiriman Biteship */}
                  <div className="border-t border-[var(--color-hairline)] pt-2 divide-y divide-[var(--color-hairline)]">
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenAccordion((prev) => (prev === "spec" ? null : "spec"))
                        }
                        className="flex w-full items-center justify-between py-3 text-left text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] cursor-pointer"
                      >
                        <span>SPESIFIKASI MATERIAL &amp; PERAWATAN</span>
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            openAccordion === "spec" ? "rotate-180" : ""
                          }`}
                          strokeWidth={1.5}
                        />
                      </button>
                      {openAccordion === "spec" ? (
                        <div className="pb-3 text-xs leading-relaxed text-[var(--color-ink-secondary)] space-y-1">
                          <p>{product.materialInfo || "Material pilihan studio PUMVE."}</p>
                          <p className="tabular-nums">Berat pengiriman: {product.weightGram} gram.</p>
                          {selectedVariant ? (
                            <p className="font-mono text-[var(--color-ink-muted)]">
                              Kode Varian: {selectedVariant.skuCode} • Warna:{" "}
                              {selectedVariant.colorName}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenAccordion((prev) => (prev === "shipping" ? null : "shipping"))
                        }
                        className="flex w-full items-center justify-between py-3 text-left text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] cursor-pointer"
                      >
                        <span>PENGIRIMAN &amp; RETUR</span>
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            openAccordion === "shipping" ? "rotate-180" : ""
                          }`}
                          strokeWidth={1.5}
                        />
                      </button>
                      {openAccordion === "shipping" ? (
                        <div className="pb-3 text-xs leading-relaxed text-[var(--color-ink-secondary)] space-y-2">
                          <p className="flex items-start gap-2">
                            <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                            <span>
                              Pengiriman ke seluruh Indonesia melalui kurir resmi (JNE, SiCepat,
                              J&amp;T, Anteraja). Estimasi ongkos kirim dihitung otomatis saat
                              checkout.
                            </span>
                          </p>
                          <button
                            type="button"
                            onClick={() => openOverlay("OV12")}
                            className="font-mono text-xs underline underline-offset-4 text-[var(--color-ink)] cursor-pointer"
                          >
                            Baca Kebijakan Retur &amp; CS WhatsApp →
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {product ? (
        <StickyMobileBar>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--color-ink)]">
                {selectedVariant ? `Ukuran ${selectedVariant.size}` : "Pilih Ukuran"}
              </p>
              <p className="text-sm font-bold text-[var(--color-ink)] tabular-nums">
                {formatIDR(unitPrice)}
              </p>
            </div>
            {isAdmin ? (
              <Link href="/admin/products" className="shrink-0">
                <Button type="button" variant="primary" size="compact">
                  KELOLA DI PANEL ADMIN
                </Button>
              </Link>
            ) : (
              <Button
                type="button"
                variant="primary"
                disabled={product.isSoldOut || !selectedVariant || selectedVariant.stockQty <= 0}
                isLoading={isAdding}
                onClick={() => void handleAddToCart()}
                className="shrink-0"
              >
                {product.isSoldOut ? "SOLD OUT" : "TAMBAH KE BAG"}
              </Button>
            )}
          </div>
        </StickyMobileBar>
      ) : null}

      <Footer />
    </div>
  );
}
