"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { ProductCard } from "@/components/catalog/ProductCard";
import { DropQuotaMeter } from "@/components/drop/DropQuotaMeter";
import { FirstDropCountdown } from "@/components/drop/FirstDropCountdown";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { Button } from "@/components/ui/Button";
import { formatDateWIB } from "@/lib/format";
import { catalogService } from "@/services/catalogService";
import { lookbookService } from "@/services/lookbookService";
import type { HomePayload } from "@/types/catalog";
import type { LookbookPost } from "@/types/lookbook";

export default function HomePage() {
  const [home, setHome] = useState<HomePayload | null>(null);
  const [lookbookPosts, setLookbookPosts] = useState<LookbookPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHome = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const [homeData, postList] = await Promise.all([
        catalogService.getHome(),
        lookbookService.listPosts(undefined, 3).catch(() => [] as LookbookPost[]),
      ]);
      setHome(homeData);
      setLookbookPosts(postList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat halaman utama.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      catalogService.getHome(),
      lookbookService.listPosts(undefined, 3).catch(() => [] as LookbookPost[]),
    ])
      .then(([homeData, postList]) => {
        if (!active) return;
        setHome(homeData);
        setLookbookPosts(postList);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Gagal memuat halaman utama.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const heroBanner = home?.heroBanner ?? null;
  const heroEyebrow = heroBanner?.eyebrow || "PUMVE STUDIO INDONESIA";
  const heroTitle = heroBanner?.title || "Koleksi Terbaru";
  const heroSubtitle =
    heroBanner?.subtitle ||
    "Rilis resmi langsung dari studio PUMVE. Siluet monokrom heavyweight dengan konstruksi garmen presisi.";
  const heroImageUrl =
    heroBanner?.imageUrl || heroBanner?.imageDesktopUrl || "/images/editorial/p1_w001.png";

  const activeDrop = home?.activeDropSummary ?? null;
  const lastEndedDrop = home?.lastEndedDrop ?? null;
  const featuredProducts = home?.featuredProducts ?? [];

  const isActiveLiveOrUpcoming =
    activeDrop && activeDrop.status !== "ENDED" && !activeDrop.isEnded;

  const secondaryHeroHref = isActiveLiveOrUpcoming
    ? `/drops/${encodeURIComponent(activeDrop.slug)}`
    : "/lookbook";
  const secondaryHeroLabel = isActiveLiveOrUpcoming
    ? activeDrop.status === "LIVE"
      ? activeDrop.isQuotaExhausted
        ? "LIHAT KOLEKSI DROP"
        : activeDrop.discountPercent > 0
          ? `FIRST DROP -${activeDrop.discountPercent}%`
          : "LIHAT FIRST DROP"
      : activeDrop.discountPercent > 0
        ? `UPCOMING DROP -${activeDrop.discountPercent}%`
        : "UPCOMING DROP"
    : "BACA LOOKBOOK";

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/" />

      <main className="flex-1">
        {/* 1. Editorial Hero Terkelola dari Admin Hero Beranda */}
        <section className="w-full border-b border-[var(--color-hairline)] bg-[#0A0A0A] text-[#F4F2ED]">
          <div className="mx-auto grid w-full max-w-[1280px] grid-cols-1 md:grid-cols-12">
            <div className="flex flex-col justify-between gap-8 px-4 py-10 md:col-span-7 md:px-6 md:py-16">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.08em] text-[#D4D4D4]">
                  {heroEyebrow}
                </p>
                <h1 className="font-display-hero mt-4 text-[#F4F2ED]">{heroTitle}</h1>
                <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#D4D4D4] md:text-base">
                  {heroSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link href="/catalog">
                  <Button
                    variant="secondary"
                    className="bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                  >
                    <span>JELAJAHI KOLEKSI</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                  </Button>
                </Link>
                <Link href={secondaryHeroHref}>
                  <Button variant="inverseOutline">{secondaryHeroLabel}</Button>
                </Link>
              </div>
            </div>

            <div className="relative min-h-[340px] border-t border-[#262626] md:col-span-5 md:min-h-[480px] md:border-l md:border-t-0">
              <Image
                src={heroImageUrl}
                alt={heroTitle}
                fill
                priority
                sizes="(max-width: 768px) 100vw, 45vw"
                className="object-cover"
              />
            </div>
          </div>
        </section>

        {/* 2. Blok First-Drop Campaign Eksklusif dengan Poster Campaign Nyata */}
        {isLoading ? (
          <section className="mx-auto w-full max-w-[1280px] px-4 pt-8 md:px-6 md:pt-12">
            <div className="h-56 animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]" />
          </section>
        ) : isActiveLiveOrUpcoming ? (
          <section className="mx-auto w-full max-w-[1280px] px-4 pt-8 md:px-6 md:pt-12">
            <div className="grid grid-cols-1 border border-[var(--color-border-strong)] bg-[#0A0A0A] text-[#F4F2ED] md:grid-cols-12">
              <div className="relative min-h-[240px] border-b border-[#262626] bg-[#141414] md:col-span-4 md:min-h-full md:border-b-0 md:border-r">
                <Image
                  src={activeDrop.posterUrl || "/images/editorial/p1_w001.png"}
                  alt={activeDrop.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover"
                />
              </div>

              <div className="flex flex-col justify-between gap-5 p-6 md:col-span-4 md:p-7">
                <div className="flex flex-col items-start gap-3">
                  <BrandLogo variant="capsule" placement="custom" />
                  <div>
                    <p className="font-mono text-xs uppercase tracking-[0.08em] text-[#D4D4D4]">
                      {activeDrop.status === "LIVE"
                        ? activeDrop.isQuotaExhausted
                          ? "• Kuota Promo Terpenuhi"
                          : "• Sedang Berlangsung"
                        : "Rilis Mendatang"}{" "}
                      • {formatDateWIB(activeDrop.launchAt)}
                    </p>
                    <h2 className="font-display-section mt-2 text-[#F4F2ED]">
                      {activeDrop.title}
                    </h2>
                    {activeDrop.isQuotaExhausted && activeDrop.status === "LIVE" ? (
                      <p className="mt-2 text-xs leading-relaxed text-[#D4D4D4]">
                        {activeDrop.quotaSoldOutLabel ||
                          "Kuota promo 50% telah habis. Anda tetap dapat berbelanja dengan harga normal."}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/drops/${encodeURIComponent(activeDrop.slug)}`}>
                    <Button
                      variant="secondary"
                      className="bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                    >
                      <span>BUKA HALAMAN FIRST DROP</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                  </Link>
                </div>
              </div>

              <div className="flex flex-col justify-center gap-3 border-t border-[#262626] p-6 md:col-span-4 md:border-l md:border-t-0 md:p-7">
                <FirstDropCountdown
                  targetAt={
                    activeDrop.status === "UPCOMING" ? activeDrop.launchAt : activeDrop.endsAt
                  }
                  serverTime={activeDrop.serverTime}
                  label={activeDrop.status === "UPCOMING" ? "Rilis Dalam" : "Berakhir Dalam"}
                  inverted
                />
                <DropQuotaMeter
                  maxQuota={activeDrop.maxQuota}
                  remainingQuota={activeDrop.remainingQuota}
                  maxQtyPerUser={1}
                  inverted
                />
              </div>
            </div>
          </section>
        ) : lastEndedDrop ? (
          <section className="mx-auto w-full max-w-[1280px] px-4 pt-8 md:px-6 md:pt-12">
            <div className="grid grid-cols-1 border border-[var(--color-border-strong)] bg-[#0A0A0A] text-[#F4F2ED] md:grid-cols-12">
              <div className="relative min-h-[220px] border-b border-[#262626] bg-[#141414] md:col-span-4 md:min-h-full md:border-b-0 md:border-r">
                <Image
                  src={lastEndedDrop.posterUrl || "/images/editorial/p1_w001.png"}
                  alt={lastEndedDrop.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover opacity-60 grayscale"
                />
                <span className="absolute left-3 top-3 border border-[#F4F2ED]/40 bg-[#0A0A0A]/90 px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[#F4F2ED]">
                  EVENT BERAKHIR
                </span>
              </div>

              <div className="flex flex-col justify-between gap-5 p-6 md:col-span-8 md:p-7">
                <div className="flex flex-col items-start gap-2">
                  <p className="font-mono text-xs uppercase tracking-[0.08em] text-[#D4D4D4]">
                    DROP TELAH SELESAI • BERAKHIR {formatDateWIB(lastEndedDrop.endsAt)}
                  </p>
                  <h2 className="font-display-section text-[#F4F2ED]">{lastEndedDrop.title}</h2>
                  <p className="max-w-xl text-xs leading-relaxed text-[#D4D4D4]">
                    {lastEndedDrop.quotaSoldOutLabel ||
                      "Periode rilis terbatas ini telah selesai. Jelajahi koleksi reguler studio kami yang tersedia."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/drops/${encodeURIComponent(lastEndedDrop.slug)}`}>
                    <Button variant="inverseOutline">LIHAT DETAIL DROP</Button>
                  </Link>
                  <Link href="/catalog">
                    <Button
                      variant="secondary"
                      className="bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                    >
                      <span>JELAJAHI KATALOG</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* 3. Katalog Pilihan Terbaru */}
        <section className="mx-auto w-full max-w-[1280px] px-4 py-10 md:px-6 md:py-14">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--color-hairline)] pb-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                RILIS PILIHAN
              </p>
              <h2 className="font-display-section mt-1 text-[var(--color-ink)]">
                KOLEKSI TERBARU
              </h2>
            </div>
            <Link
              href="/catalog"
              className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] underline underline-offset-4"
            >
              LIHAT SEMUA KATALOG →
            </Link>
          </div>

          {error ? (
            <div className="mt-6 flex flex-col items-start gap-3 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-5 text-sm text-[var(--color-danger-fg)]">
              <p>{error}</p>
              <Button variant="outline" size="compact" onClick={() => void loadHome()}>
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                COBA LAGI
              </Button>
            </div>
          ) : isLoading ? (
            <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[3/4] animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]"
                />
              ))}
            </div>
          ) : featuredProducts.length === 0 ? (
            <div className="mt-6 border border-[var(--color-hairline)] p-8 text-center">
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                Belum ada produk unggulan yang tersedia.
              </p>
              <Link href="/catalog" className="mt-3 inline-block">
                <Button variant="outline" size="compact">
                  BUKA KATALOG
                </Button>
              </Link>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
              {featuredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </section>

        {/* 4. Cuplikan Jurnal Lookbook Terbaru */}
        {lookbookPosts.length > 0 ? (
          <section className="border-t border-[var(--color-hairline)] bg-[var(--color-surface)]">
            <div className="mx-auto w-full max-w-[1280px] px-4 py-10 md:px-6 md:py-14">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--color-hairline)] pb-4">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                    JURNAL LOOKBOOK
                  </p>
                  <h2 className="font-display-section mt-1 text-[var(--color-ink)]">
                    CATATAN STUDIO &amp; MATERIAL
                  </h2>
                </div>
                <Link
                  href="/lookbook"
                  className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] underline underline-offset-4"
                >
                  BACA SEMUA ARTIKEL →
                </Link>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
                {lookbookPosts.map((post) => (
                  <article
                    key={post.id}
                    className="flex flex-col justify-between border border-[var(--color-hairline)] bg-[var(--color-canvas)]"
                  >
                    <div>
                      <Link
                        href={`/lookbook/${encodeURIComponent(post.slug)}`}
                        className="relative block aspect-[4/3] w-full overflow-hidden border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)]"
                      >
                        <Image
                          src={post.coverImageUrl}
                          alt={post.title}
                          fill
                          sizes="(max-width: 768px) 100vw, 33vw"
                          className="object-cover"
                        />
                        <span className="absolute left-3 top-3 rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--color-inverse)]">
                          {post.tag}
                        </span>
                      </Link>
                      <div className="p-4">
                        <p className="font-mono text-xs text-[var(--color-ink-muted)]">
                          {formatDateWIB(post.publishedAt)}
                        </p>
                        <h3 className="mt-1.5 text-base font-bold leading-snug text-[var(--color-ink)]">
                          <Link
                            href={`/lookbook/${encodeURIComponent(post.slug)}`}
                            className="hover:underline"
                          >
                            {post.title}
                          </Link>
                        </h3>
                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
                          {post.excerpt}
                        </p>
                      </div>
                    </div>
                    <div className="border-t border-[var(--color-hairline)] px-4 py-3">
                      <Link
                        href={`/lookbook/${encodeURIComponent(post.slug)}`}
                        className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[var(--color-ink)] hover:underline"
                      >
                        <span>BACA ARTIKEL</span>
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        ) : null}
      </main>

      <Footer />
    </div>
  );
}
