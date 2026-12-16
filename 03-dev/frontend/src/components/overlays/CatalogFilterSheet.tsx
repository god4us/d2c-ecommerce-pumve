"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useOverlay } from "@/contexts/OverlayContext";
import type { Category, GenderType, ProductFilterQuery, SizeCode } from "@/types/catalog";

export interface CatalogFilterSheetProps {
  filters: ProductFilterQuery;
  categories: Category[];
  onApply: (next: ProductFilterQuery) => void;
  onReset: () => void;
}

const GENDERS: { label: string; value: GenderType }[] = [
  { label: "Unisex", value: "UNISEX" },
  { label: "Pria", value: "MEN" },
  { label: "Wanita", value: "WOMEN" },
];

const SIZES: (SizeCode | "ALL")[] = ["ALL", "S", "M", "L", "XL", "ALL SIZE"];

function CatalogFilterSheetContent({
  filters,
  categories,
  onApply,
  onReset,
  onClose,
}: CatalogFilterSheetProps & { onClose: () => void }) {
  const [draft, setDraft] = useState<ProductFilterQuery>(() => filters);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const categoryOptions = [
    { label: "Semua Kategori", value: "ALL" },
    ...categories.map((c) => ({ label: c.name, value: c.slug })),
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Filter dan Urutkan Katalog"
      className="fixed inset-0 z-50 flex items-end md:hidden"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--color-overlay-backdrop)]"
      />
      <div className="relative z-10 flex max-h-[85vh] w-full flex-col rounded-t-[8px] border-t border-[var(--color-border-strong)] bg-[var(--color-surface)] shadow-[var(--shadow-overlay)]">
        <div className="flex items-center justify-between border-b border-[var(--color-hairline)] px-5 py-4">
          <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
            FILTER &amp; URUTKAN
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup filter"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] text-[var(--color-ink)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              GENDER
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {GENDERS.map((g) => {
                const active = (draft.gender || "UNISEX") === g.value;
                return (
                  <button
                    key={g.value}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, gender: g.value }))}
                    className={`h-10 border px-3 text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer ${
                      active
                        ? "border-[var(--color-border-strong)] bg-[var(--color-ink)] text-[var(--color-inverse)]"
                        : "border-[var(--color-control-border)] bg-[var(--color-surface)] text-[var(--color-ink)]"
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              KATEGORI
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {categoryOptions.map((c) => {
                const active = (draft.category || "ALL") === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, category: c.value }))}
                    className={`h-10 border px-3.5 text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer ${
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

          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              UKURAN
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {SIZES.map((sz) => {
                const active = (draft.size || "ALL") === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, size: sz }))}
                    className={`h-10 min-w-[48px] border px-3 text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer ${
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

          <div>
            <label
              htmlFor="mobile-sort-select"
              className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]"
            >
              URUTKAN
            </label>
            <select
              id="mobile-sort-select"
              value={draft.sort || "newest"}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  sort: e.target.value as ProductFilterQuery["sort"],
                }))
              }
              className="mt-2 h-11 w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
            >
              <option value="newest">Terbaru</option>
              <option value="price_asc">Harga Terendah</option>
              <option value="price_desc">Harga Tertinggi</option>
            </select>
          </div>
        </div>

        <div className="flex gap-3 border-t border-[var(--color-hairline)] px-5 py-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => {
              onReset();
              onClose();
            }}
          >
            RESET
          </Button>
          <Button
            type="button"
            variant="primary"
            className="flex-1"
            onClick={() => {
              onApply({ ...draft, page: 1 });
              onClose();
            }}
          >
            TERAPKAN
          </Button>
        </div>
      </div>
    </div>
  );
}

export function CatalogFilterSheet({
  filters,
  categories,
  onApply,
  onReset,
}: CatalogFilterSheetProps) {
  const { activeOverlay, closeOverlay } = useOverlay();
  if (activeOverlay !== "OV02") return null;

  return (
    <CatalogFilterSheetContent
      filters={filters}
      categories={categories}
      onApply={onApply}
      onReset={onReset}
      onClose={closeOverlay}
    />
  );
}
