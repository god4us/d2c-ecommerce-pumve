"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw, SlidersHorizontal, X } from "lucide-react";
import { ProductCard } from "@/components/catalog/ProductCard";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { CatalogFilterSheet } from "@/components/overlays/CatalogFilterSheet";
import { Button } from "@/components/ui/Button";
import { useOverlay } from "@/contexts/OverlayContext";
import { catalogService } from "@/services/catalogService";
import type { PaginationMeta } from "@/types/api";
import type {
  Category,
  GenderType,
  Product,
  ProductFilterQuery,
  SizeCode,
} from "@/types/catalog";

const GENDER_OPTIONS: { label: string; value: GenderType }[] = [
  { label: "Unisex", value: "UNISEX" },
  { label: "Pria", value: "MEN" },
  { label: "Wanita", value: "WOMEN" },
];

const SIZE_OPTIONS: (SizeCode | "ALL")[] = ["ALL", "S", "M", "L", "XL", "ALL SIZE"];

function CatalogContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openOverlay } = useOverlay();

  const filters = useMemo<ProductFilterQuery>(() => {
    const pageRaw = Number(searchParams.get("page") || "1");
    const rawGender = searchParams.get("gender");
    const resolvedGender: GenderType =
      rawGender === "MEN" || rawGender === "WOMEN" || rawGender === "UNISEX"
        ? rawGender
        : "UNISEX";
    return {
      q: searchParams.get("q") || "",
      category: searchParams.get("category") || "ALL",
      gender: resolvedGender,
      size: (searchParams.get("size") as SizeCode | "ALL") || "ALL",
      sort: (searchParams.get("sort") as ProductFilterQuery["sort"]) || "newest",
      page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
      limit: 12,
    };
  }, [searchParams]);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 12,
    totalItems: 0,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void catalogService
      .getCategories()
      .then((list) => {
        if (active) setCategories(list);
      })
      .catch(() => {
        if (active) setCategories([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const pushFilters = useCallback(
    (next: ProductFilterQuery) => {
      const qs = new URLSearchParams();
      if (next.q && next.q.trim()) qs.set("q", next.q.trim());
      if (next.category && next.category !== "ALL") qs.set("category", next.category);
      if (next.gender) qs.set("gender", next.gender);
      if (next.size && next.size !== "ALL") qs.set("size", next.size);
      if (next.sort && next.sort !== "newest") qs.set("sort", next.sort);
      if (next.page && next.page > 1) qs.set("page", String(next.page));
      const str = qs.toString();
      router.push(str ? `/catalog?${str}` : "/catalog");
    },
    [router]
  );

  const resetFilters = useCallback(() => {
    router.push("/catalog");
  }, [router]);

  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const res = await catalogService.getProducts(filters);
      setProducts(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat katalog produk.");
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadProducts();
    }, 0);
    return () => clearTimeout(t);
  }, [loadProducts]);

  const categoryOptions = [
    { label: "Semua", value: "ALL" },
    ...categories.map((c) => ({ label: c.name, value: c.slug })),
  ];

  const activeChips: { key: keyof ProductFilterQuery; label: string }[] = [];
  if (filters.q) activeChips.push({ key: "q", label: `Cari: "${filters.q}"` });
  if (filters.gender && filters.gender !== "UNISEX") {
    activeChips.push({
      key: "gender",
      label: `Gender: ${filters.gender === "MEN" ? "Pria" : "Wanita"}`,
    });
  }
  if (filters.category && filters.category !== "ALL") {
    activeChips.push({ key: "category", label: `Kategori: ${filters.category.toUpperCase()}` });
  }
  if (filters.size && filters.size !== "ALL") {
    activeChips.push({ key: "size", label: `Ukuran: ${filters.size}` });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/catalog" />

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-hairline)] pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              {meta.totalItems} ARTIKEL TERSEDIA
            </p>
            <h1 className="font-display-section mt-1 text-[var(--color-ink)]">
              KOLEKSI PUMVE
            </h1>
          </div>

          <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
            <Button
              type="button"
              variant="outline"
              size="compact"
              onClick={() => openOverlay("OV02")}
              className="md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} />
              <span>FILTER &amp; URUTKAN</span>
            </Button>

            <div className="hidden md:flex items-center gap-2">
              <label
                htmlFor="catalog-sort"
                className="font-mono text-xs uppercase text-[var(--color-ink-muted)]"
              >
                URUTKAN:
              </label>
              <select
                id="catalog-sort"
                value={filters.sort || "newest"}
                onChange={(e) =>
                  pushFilters({
                    ...filters,
                    sort: e.target.value as ProductFilterQuery["sort"],
                    page: 1,
                  })
                }
                className="h-10 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-ink)]"
              >
                <option value="newest">Terbaru</option>
                <option value="price_asc">Harga Terendah</option>
                <option value="price_desc">Harga Tertinggi</option>
              </select>
            </div>
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeChips.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() =>
                  pushFilters({
                    ...filters,
                    [chip.key]: chip.key === "q" ? "" : chip.key === "gender" ? "UNISEX" : "ALL",
                    page: 1,
                  })
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] px-3 font-mono text-xs text-[var(--color-ink)] cursor-pointer"
              >
                <span>{chip.label}</span>
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className="px-2 font-mono text-xs uppercase underline underline-offset-4 text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] cursor-pointer"
            >
              Reset ke Unisex
            </button>
          </div>
        ) : null}

        {/* Desktop Sidebar + Grid */}
        <div className="mt-6 flex flex-col gap-8 md:flex-row">
          <aside className="hidden md:block md:w-[260px] md:shrink-0">
            <div className="sticky top-[84px] flex flex-col gap-6 border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
              {/* Gender (Default UNISEX) */}
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                  GENDER
                </p>
                <div className="mt-2.5 flex flex-col gap-1.5">
                  {GENDER_OPTIONS.map((g) => {
                    const active = (filters.gender || "UNISEX") === g.value;
                    return (
                      <button
                        key={g.value}
                        type="button"
                        onClick={() => pushFilters({ ...filters, gender: g.value, page: 1 })}
                        className={`flex h-9 items-center justify-between px-3 text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer ${
                          active
                            ? "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                            : "bg-[var(--color-surface-muted)] text-[var(--color-ink)] hover:bg-[var(--color-hairline)]"
                        }`}
                      >
                        <span>{g.label}</span>
                        {active ? <span className="font-mono">•</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Kategori Dinamis */}
              <div className="border-t border-[var(--color-hairline)] pt-5">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                  KATEGORI
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {categoryOptions.map((c) => {
                    const active = (filters.category || "ALL") === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => pushFilters({ ...filters, category: c.value, page: 1 })}
                        className={`h-9 border px-3 text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer ${
                          active
                            ? "border-[var(--color-border-strong)] bg-[var(--color-ink)] text-[var(--color-inverse)]"
                            : "border-[var(--color-control-border)] bg-[var(--color-surface)] text-[var(--color-ink)]"
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ukuran */}
              <div className="border-t border-[var(--color-hairline)] pt-5">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                  UKURAN TERSEDIA
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {SIZE_OPTIONS.map((sz) => {
                    const active = (filters.size || "ALL") === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => pushFilters({ ...filters, size: sz, page: 1 })}
                        className={`h-9 min-w-[44px] border px-2.5 text-xs font-semibold uppercase cursor-pointer ${
                          active
                            ? "border-[var(--color-border-strong)] bg-[var(--color-ink)] text-[var(--color-inverse)]"
                            : "border-[var(--color-control-border)] bg-[var(--color-surface)] text-[var(--color-ink)]"
                        }`}
                      >
                        {sz === "ALL" ? "Semua" : sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Button type="button" variant="outline" size="compact" fullWidth onClick={resetFilters}>
                RESET FILTER
              </Button>
            </div>
          </aside>

          {/* Product Grid */}
          <div className="min-w-0 flex-1">
            {error ? (
              <div className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-6 text-sm text-[var(--color-danger-fg)]">
                <p>{error}</p>
                <Button
                  variant="outline"
                  size="compact"
                  onClick={() => void loadProducts()}
                  className="mt-3"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                  COBA LAGI
                </Button>
              </div>
            ) : isLoading ? (
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 md:gap-5">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[3/4] animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]"
                  />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
                <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                  0 HASIL DITEMUKAN
                </p>
                <h2 className="mt-2 text-base font-semibold text-[var(--color-ink)]">
                  Tidak ada artikel yang cocok dengan filter Anda.
                </h2>
                <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                  Ubah pilihan gender, kategori, ukuran, atau lihat semua koleksi.
                </p>
                <Button
                  variant="primary"
                  size="compact"
                  onClick={() => pushFilters({ ...filters, gender: "ALL", category: "ALL", size: "ALL", q: "", page: 1 })}
                  className="mt-5"
                >
                  TAMPILKAN SEMUA KOLEKSI
                </Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 md:gap-5">
                  {products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>

                {meta.totalPages > 1 ? (
                  <div className="mt-8 flex items-center justify-between border-t border-[var(--color-hairline)] pt-5">
                    <Button
                      variant="outline"
                      size="compact"
                      disabled={meta.page <= 1}
                      onClick={() => pushFilters({ ...filters, page: meta.page - 1 })}
                    >
                      ← SEBELUMNYA
                    </Button>
                    <span className="font-mono text-xs text-[var(--color-ink-muted)] tabular-nums">
                      HALAMAN {meta.page} / {meta.totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="compact"
                      disabled={meta.page >= meta.totalPages}
                      onClick={() => pushFilters({ ...filters, page: meta.page + 1 })}
                    >
                      BERIKUTNYA →
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </main>

      <CatalogFilterSheet
        filters={filters}
        categories={categories}
        onApply={pushFilters}
        onReset={resetFilters}
      />
      <Footer />
    </div>
  );
}

export default function CatalogPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--color-canvas)]">
          <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
            MEMUAT KATALOG...
          </p>
        </div>
      }
    >
      <CatalogContent />
    </Suspense>
  );
}
