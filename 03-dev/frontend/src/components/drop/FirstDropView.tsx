"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CheckCircle2, Info, Lock, RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { SizePill } from "@/components/catalog/SizePill";
import { DropQuotaMeter } from "@/components/drop/DropQuotaMeter";
import { FirstDropCountdown } from "@/components/drop/FirstDropCountdown";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatDateWIB, formatIDR } from "@/lib/format";
import type { SizeCode } from "@/types/catalog";
import type { DropDetailPayload } from "@/types/drop";

export interface FirstDropViewProps {
  data: DropDetailPayload | null;
  isLoading: boolean;
  error?: string;
  onRetry?: () => void;
}

export function FirstDropView({ data, isLoading, error, onRetry }: FirstDropViewProps) {
  const { isAdmin } = useAuth();
  const { addItem } = useCart();
  const { openOverlay } = useOverlay();

  const [selectedSizeByProduct, setSelectedSizeByProduct] = useState<Record<string, SizeCode>>({});
  const [addingProductId, setAddingProductId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const campaign = data?.campaign;
  const isUpcoming = campaign ? campaign.status === "UPCOMING" : false;
  const isEnded = campaign
    ? campaign.status === "ENDED" || Boolean(campaign.isEnded)
    : false;
  const isAllSoldOut = campaign ? Boolean(campaign.isAllProductsSoldOut) : false;
  const isClosedExperience = isEnded || isAllSoldOut;
  const isQuotaExhausted = campaign
    ? Boolean(campaign.isQuotaExhausted) || campaign.remainingQuota <= 0
    : false;
  const isQuotaOpen = campaign
    ? campaign.status === "LIVE" &&
      !isEnded &&
      !isQuotaExhausted &&
      !isAllSoldOut &&
      !data?.userHasClaimed
    : false;

  const resolveSize = (productId: string, variants: { size: SizeCode; stockQty: number }[]) => {
    if (selectedSizeByProduct[productId]) return selectedSizeByProduct[productId];
    return variants.find((v) => v.stockQty > 0)?.size ?? "";
  };

  const handleQuickAdd = async (productId: string) => {
    if (!data || isUpcoming || isEnded) return;
    const product = data.products.find((p) => p.id === productId);
    if (!product || product.isSoldOut) return;

    const chosenSize = resolveSize(productId, product.variants);
    const variant = product.variants.find((v) => v.size === chosenSize && v.stockQty > 0);
    if (!variant) {
      setActionFeedback({ type: "err", text: "Pilih ukuran yang tersedia terlebih dahulu." });
      return;
    }

    setAddingProductId(productId);
    setActionFeedback(null);
    try {
      await addItem(variant.id, 1);
      setActionFeedback({
        type: "ok",
        text: `${product.name} (${variant.size}) ditambahkan ke keranjang.`,
      });
      openOverlay("OV01");
    } catch (err) {
      setActionFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menambahkan ke keranjang.",
      });
    } finally {
      setAddingProductId(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/drops" />

      <main className="flex-1">
        {isLoading ? (
          <div className="mx-auto w-full max-w-[1280px] px-4 py-10 md:px-6">
            <div className="h-72 animate-pulse bg-[var(--color-surface-muted)]" />
          </div>
        ) : error ? (
          <div className="mx-auto w-full max-w-[1280px] px-4 py-14 md:px-6">
            <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-8 text-center">
              <p className="font-mono text-xs uppercase text-[var(--color-danger-fg)]">
                Gagal Memuat First-Drop
              </p>
              <h1 className="font-display-section mt-2 text-[var(--color-ink)]">{error}</h1>
              <div className="mt-5 flex justify-center gap-3">
                {onRetry ? (
                  <Button variant="outline" onClick={onRetry}>
                    <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
                    COBA LAGI
                  </Button>
                ) : null}
                <Link href="/catalog">
                  <Button variant="primary">JELAJAHI KATALOG</Button>
                </Link>
              </div>
            </div>
          </div>
        ) : !data || !campaign ? (
          <div className="mx-auto w-full max-w-[1280px] px-4 py-16 md:px-6 md:py-24">
            <div className="mx-auto max-w-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] p-8 text-center md:p-12">
              <div className="mx-auto flex justify-center">
                <BrandLogo variant="wordmark" placement="navbar" />
              </div>
              <p className="mt-6 font-mono text-xs uppercase tracking-[0.08em] text-[var(--color-ink-muted)]">
                RILIS TERBATAS PUMVE
              </p>
              <h1 className="font-display-section mt-2 text-[var(--color-ink)]">
                BELUM ADA FIRST-DROP AKTIF
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
                Koleksi rilis terbatas berikutnya sedang disiapkan. Jelajahi koleksi reguler kami
                atau baca jurnal di Lookbook sambil menunggu rilis berikutnya.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Link href="/catalog">
                  <Button variant="primary">JELAJAHI KATALOG</Button>
                </Link>
                <Link href="/lookbook">
                  <Button variant="outline">BACA LOOKBOOK</Button>
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Dark Obsidian Editorial Header */}
            <section className="w-full border-b border-[#262626] bg-[#0A0A0A] px-4 py-12 text-[#F4F2ED] md:px-6 md:py-16">
              <div className="mx-auto flex w-full max-w-3xl flex-col items-center text-center">
                {campaign.posterUrl ? (
                  <div className="relative mb-6 aspect-[16/9] w-full max-w-2xl overflow-hidden border border-[#262626] bg-[#141414]">
                    <Image
                      src={campaign.posterUrl}
                      alt={campaign.title}
                      fill
                      priority
                      sizes="(max-width: 768px) 100vw, 672px"
                      className={`object-cover ${
                        isClosedExperience ? "opacity-60 grayscale" : ""
                      }`}
                    />
                    {isClosedExperience ? (
                      <div className="absolute left-3 top-3 border border-[#F4F2ED]/40 bg-[#0A0A0A]/90 px-3 py-1 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-[#F4F2ED]">
                        {isEnded ? "EVENT BERAKHIR" : "SOLD OUT"}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <BrandLogo variant="capsule" placement="custom" />
                )}

                {isClosedExperience ? (
                  <span className="mb-3 border border-[#404040] bg-[#141414] px-3 py-1 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-[#F4F2ED]">
                    {isEnded ? "EVENT BERAKHIR" : "SOLD OUT"}
                  </span>
                ) : null}

                <p className="mt-2 font-mono text-xs uppercase tracking-[0.1em] text-[#D4D4D4]">
                  {isUpcoming
                    ? `Dirilis pada ${formatDateWIB(campaign.launchAt)}`
                    : isEnded
                      ? `Periode Drop berakhir pada ${formatDateWIB(campaign.endsAt)}`
                      : `Periode Drop s.d ${formatDateWIB(campaign.endsAt)}`}
                </p>
                <h1 className="font-display-hero mt-2 text-[#F4F2ED]">{campaign.title}</h1>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#D4D4D4]">
                  {campaign.description}
                </p>

                {isClosedExperience ? (
                  <div className="mt-8 w-full border border-[#404040] bg-[#141414] p-6 text-left">
                    <p className="font-mono text-xs font-semibold uppercase tracking-[0.08em] text-[#F4F2ED]">
                      {isEnded ? "DROP TELAH SELESAI" : "SELURUH STOK TERJUAL HABIS"}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-[#D4D4D4]">
                      {campaign.quotaSoldOutLabel
                        ? `${campaign.quotaSoldOutLabel} `
                        : ""}
                      {isEnded
                        ? `Periode promo rilis ini resmi ditutup pada ${formatDateWIB(
                            campaign.endsAt
                          )}.`
                        : "Seluruh stok artikel pada edisi ini telah habis terjual."}
                    </p>
                    <div className="mt-5 flex flex-wrap gap-3">
                      {data.nextUpcomingDrop ? (
                        <Link href={`/drops/${encodeURIComponent(data.nextUpcomingDrop.slug)}`}>
                          <Button
                            variant="secondary"
                            className="bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                          >
                            LIHAT RILIS BERIKUTNYA →
                          </Button>
                        </Link>
                      ) : null}
                      <Link href="/catalog">
                        <Button
                          variant={data.nextUpcomingDrop ? "inverseOutline" : "secondary"}
                          className={
                            data.nextUpcomingDrop
                              ? ""
                              : "bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                          }
                        >
                          JELAJAHI KATALOG
                        </Button>
                      </Link>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mt-8 grid w-full grid-cols-1 gap-4 text-left">
                      <FirstDropCountdown
                        targetAt={isUpcoming ? campaign.launchAt : campaign.endsAt}
                        serverTime={data.serverTime}
                        label={isUpcoming ? "Rilis Dalam" : "Berakhir Dalam"}
                        inverted
                      />
                      <DropQuotaMeter
                        maxQuota={campaign.maxQuota}
                        remainingQuota={campaign.remainingQuota}
                        maxQtyPerUser={campaign.maxQtyPerUser}
                        inverted
                      />
                    </div>

                    {/* Campaign State Notice */}
                    <div className="mt-5 w-full text-left">
                      {isUpcoming ? (
                        <div className="flex items-start gap-2.5 border border-[#404040] bg-[#141414] p-4 text-xs text-[#F4F2ED]">
                          <Lock className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                          <span>
                            Rilis belum dibuka. Pembelian akan dibuka otomatis pada{" "}
                            {formatDateWIB(campaign.launchAt)}.
                          </span>
                        </div>
                      ) : isQuotaExhausted ? (
                        <div className="flex items-start gap-2.5 border border-[#F4F2ED]/40 bg-[#141414] p-4 text-xs text-[#F4F2ED]">
                          <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                          <div className="space-y-1">
                            <p className="font-mono font-semibold uppercase tracking-[0.04em]">
                              Kuota Promo {campaign.discountPercent}% Telah Terpenuhi
                            </p>
                            <p className="text-[#D4D4D4]">
                              {campaign.quotaSoldOutLabel
                                ? `${campaign.quotaSoldOutLabel} `
                                : ""}
                              Anda tetap dapat membeli produk dengan harga normal selama stok
                              masih tersedia.
                            </p>
                          </div>
                        </div>
                      ) : data.userHasClaimed ? (
                        <div className="flex items-start gap-2.5 border border-[#404040] bg-[#141414] p-4 text-xs text-[#F4F2ED]">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                          <span>
                            Akun Anda sudah pernah mengklaim promo First-Drop pada rilis ini
                            (maks. {campaign.maxQtyPerUser} pcs/akun). Pembelian berikutnya tetap
                            dapat dilakukan dengan harga normal.
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* Drop Collection Grid */}
            <section className="mx-auto w-full max-w-[1280px] px-4 py-10 md:px-6 md:py-12">
              {isAdmin ? (
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-4">
                  <p className="font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
                    MODE PRATINJAU ADMIN — KELOLA DI PANEL
                  </p>
                  <Link href="/admin/drops">
                    <Button type="button" variant="primary" size="compact">
                      KELOLA FIRST-DROP DI ADMIN
                    </Button>
                  </Link>
                </div>
              ) : null}

              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--color-hairline)] pb-4">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                    KOLEKSI RILIS TERBATAS ({data.products.length} ARTIKEL)
                  </p>
                  <h2 className="font-display-section mt-1 text-[var(--color-ink)]">
                    PILIH ARTIKEL &amp; UKURAN
                  </h2>
                </div>
                {actionFeedback ? (
                  <p
                    role="status"
                    className={`font-mono text-xs font-medium ${
                      actionFeedback.type === "err"
                        ? "text-[var(--color-danger-fg)]"
                        : "text-[var(--color-success-fg)]"
                    }`}
                  >
                    {actionFeedback.text}
                  </p>
                ) : null}
              </div>

              {data.products.length === 0 ? (
                <div className="mt-6 border border-[var(--color-hairline)] p-8 text-center">
                  <p className="text-sm font-semibold text-[var(--color-ink)]">
                    Belum ada produk terdaftar untuk campaign ini.
                  </p>
                </div>
              ) : (
                <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {data.products.map((product) => {
                    const imgUrl = product.images[0]?.imageUrl || "/images/editorial/p1_w001.png";
                    const discounted = Math.round(
                      product.basePrice * (1 - campaign.discountPercent / 100)
                    );
                    const selectedSize = resolveSize(product.id, product.variants);
                    const showPromoPrice =
                      isQuotaOpen && product.isFirstDropEligible && !product.isSoldOut;

                    return (
                      <article
                        key={product.id}
                        className="flex flex-col border border-[var(--color-hairline)] bg-[var(--color-surface)]"
                      >
                        <Link
                          href={`/products/${encodeURIComponent(product.slug)}`}
                          className="relative aspect-[3/4] w-full overflow-hidden border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)]"
                        >
                          <Image
                            src={imgUrl}
                            alt={product.name}
                            fill
                            sizes="(max-width: 768px) 100vw, 25vw"
                            className={`object-cover ${
                              product.isSoldOut ? "opacity-70 grayscale" : ""
                            }`}
                          />
                          <div className="absolute left-2.5 top-2.5">
                            {product.isSoldOut ? (
                              <span className="rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-inverse)]">
                                SOLD OUT
                              </span>
                            ) : showPromoPrice ? (
                              <span className="rounded-[2px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-ink)]">
                                FIRST DROP -{campaign.discountPercent}%
                              </span>
                            ) : null}
                          </div>
                        </Link>

                        <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-[2px] border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--color-ink)]">
                                {product.categoryName}
                              </span>
                              <span className="font-mono text-xs text-[var(--color-ink-muted)]">
                                {product.gender === "MEN"
                                  ? "PRIA"
                                  : product.gender === "WOMEN"
                                    ? "WANITA"
                                    : "UNISEX"}
                              </span>
                            </div>
                            <Link
                              href={`/products/${encodeURIComponent(product.slug)}`}
                              className="block text-sm font-semibold leading-snug text-[var(--color-ink)] hover:underline"
                            >
                              {product.name}
                            </Link>
                            <div className="flex flex-wrap items-baseline gap-2 tabular-nums">
                              {showPromoPrice ? (
                                <>
                                  <span className="text-sm font-bold text-[var(--color-ink)]">
                                    {formatIDR(discounted)}
                                  </span>
                                  <span className="text-xs text-[var(--color-ink-muted)] line-through">
                                    {formatIDR(product.basePrice)}
                                  </span>
                                </>
                              ) : (
                                <span className="text-sm font-bold text-[var(--color-ink)]">
                                  {formatIDR(product.basePrice)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="space-y-3 pt-2 border-t border-[var(--color-hairline)]">
                            <div className="flex flex-wrap gap-1.5">
                              {product.variants.map((v) => (
                                <SizePill
                                  key={v.id}
                                  size={v.size}
                                  stockQty={v.stockQty}
                                  selected={selectedSize === v.size}
                                  onSelect={(sz) =>
                                    setSelectedSizeByProduct((prev) => ({
                                      ...prev,
                                      [product.id]: sz,
                                    }))
                                  }
                                />
                              ))}
                            </div>

                            {isAdmin ? (
                              <Link href="/admin/drops" className="block">
                                <Button type="button" variant="outline" fullWidth size="compact">
                                  MODE PRATINJAU ADMIN
                                </Button>
                              </Link>
                            ) : (
                              <Button
                                type="button"
                                variant="primary"
                                fullWidth
                                size="compact"
                                disabled={isUpcoming || isEnded || product.isSoldOut}
                                isLoading={addingProductId === product.id}
                                onClick={() => void handleQuickAdd(product.id)}
                              >
                                {isEnded
                                  ? "EVENT BERAKHIR"
                                  : isUpcoming
                                    ? "MENUNGGU RILIS"
                                    : product.isSoldOut
                                      ? "SOLD OUT"
                                      : "TAMBAH KE KERANJANG"}
                              </Button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
