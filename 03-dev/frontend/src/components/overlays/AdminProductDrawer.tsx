"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Plus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { useOverlay } from "@/contexts/OverlayContext";
import { adminService } from "@/services/adminService";
import { catalogService } from "@/services/catalogService";
import type { AdminProductImageInput, AdminProductInput, AdminVariantInput } from "@/types/admin";
import { ApiError } from "@/types/api";
import type { Category, GenderType, Product, SizeChartTemplate, SizeCode } from "@/types/catalog";

const PRESET_SIZES: SizeCode[] = ["S", "M", "L", "XL"];

function makeDefaultVariants(skuPrefix: string): AdminVariantInput[] {
  return PRESET_SIZES.map((size) => ({
    skuCode: `${skuPrefix}-${size}`,
    size,
    colorName: "Jet Black",
    stockQty: 5,
  }));
}

function AdminProductForm({
  editingProduct,
  initialCategories,
  initialSizeCharts,
  onSaved,
  onClose,
}: {
  editingProduct?: Product;
  initialCategories: Category[];
  initialSizeCharts: SizeChartTemplate[];
  onSaved?: (p: Product) => void;
  onClose: () => void;
}) {
  const [categories, setCategories] = useState<Category[]>(initialCategories);
  const [sizeCharts, setSizeCharts] = useState<SizeChartTemplate[]>(initialSizeCharts);
  const [name, setName] = useState(() => editingProduct?.name ?? "");
  const [slug, setSlug] = useState(() => editingProduct?.slug ?? "");
  const [categoryId, setCategoryId] = useState(
    () => editingProduct?.categoryId ?? initialCategories[0]?.id ?? "baju"
  );
  const [gender, setGender] = useState<GenderType>(() => editingProduct?.gender ?? "UNISEX");
  const [materialInfo, setMaterialInfo] = useState(
    () => editingProduct?.materialInfo ?? "100% Cotton Combed 280 GSM"
  );
  const [basePrice, setBasePrice] = useState(() =>
    String(editingProduct?.basePrice ?? 299000)
  );
  const [weightGram, setWeightGram] = useState(() =>
    String(editingProduct?.weightGram ?? 350)
  );
  const [sizeChartTemplateId, setSizeChartTemplateId] = useState(
    () => editingProduct?.sizeChartTemplateId ?? editingProduct?.sizeChartTemplate?.id ?? ""
  );
  const [images, setImages] = useState<AdminProductImageInput[]>(() =>
    editingProduct && editingProduct.images.length > 0
      ? editingProduct.images.slice(0, 5).map((img, i) => ({
          imageUrl: img.imageUrl,
          altText: img.altText || editingProduct.name,
          isPrimary: img.isPrimary || i === 0,
          sortOrder: img.sortOrder || i + 1,
        }))
      : [
          {
            imageUrl: "/images/editorial/p1_w001.png",
            altText: "",
            isPrimary: true,
            sortOrder: 1,
          },
        ]
  );
  const [description, setDescription] = useState(
    () =>
      editingProduct?.description ??
      "Artikel streetwear PUMVE dengan konstruksi garmen heavyweight."
  );
  const [variants, setVariants] = useState<AdminVariantInput[]>(() =>
    editingProduct && editingProduct.variants.length > 0
      ? editingProduct.variants.map((v) => ({
          id: v.id,
          skuCode: v.skuCode,
          size: v.size,
          colorName: v.colorName,
          priceOverride: v.priceOverride,
          stockQty: v.stockQty,
        }))
      : makeDefaultVariants("PMV-NEW-BLK")
  );
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      catalogService.getCategories().catch(() => [] as Category[]),
      adminService.listSizeCharts().catch(() => [] as SizeChartTemplate[]),
    ]).then(([catList, scList]) => {
      if (!active) return;
      if (catList.length > 0) {
        setCategories(catList);
        if (!editingProduct) {
          setCategoryId((prev) => (catList.some((c) => c.id === prev) ? prev : catList[0].id));
        }
      }
      if (scList.length > 0) {
        setSizeCharts(scList);
      }
    });
    return () => {
      active = false;
    };
  }, [editingProduct]);

  const selectedTemplate =
    sizeCharts.find((t) => t.id === sizeChartTemplateId) ?? null;

  const handleAddImageSlot = () => {
    if (images.length >= 5) return;
    setImages((prev) => [
      ...prev,
      {
        imageUrl: "",
        altText: name.trim(),
        isPrimary: false,
        sortOrder: prev.length + 1,
      },
    ]);
  };

  const handleSetPrimaryImage = (idx: number) => {
    setImages((prev) =>
      prev.map((img, i) => ({
        ...img,
        isPrimary: i === idx,
      }))
    );
  };

  const handleMoveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next.map((img, i) => ({ ...img, sortOrder: i + 1 }));
    });
  };

  const handleRemoveImage = (idx: number) => {
    if (images.length <= 1) return;
    setImages((prev) => {
      const filtered = prev.filter((_, i) => i !== idx);
      const hasPrimary = filtered.some((img) => img.isPrimary);
      return filtered.map((img, i) => ({
        ...img,
        isPrimary: hasPrimary ? img.isPrimary : i === 0,
        sortOrder: i + 1,
      }));
    });
  };

  const applyAllSizePreset = () => {
    const prefix = (slug.trim() || "PMV-NEW").slice(0, 8).toUpperCase();
    setVariants([
      {
        skuCode: `${prefix}-ALL`,
        size: "ALL SIZE",
        colorName: "Jet Black",
        stockQty: 10,
      },
    ]);
  };

  const addCustomVariantRow = () => {
    const prefix = (slug.trim() || "PMV-NEW").slice(0, 8).toUpperCase();
    setVariants((prev) => [
      ...prev,
      {
        skuCode: `${prefix}-V${prev.length + 1}`,
        size: "XXL",
        colorName: "Jet Black",
        stockQty: 5,
      },
    ]);
  };

  const removeVariantRow = (idx: number) => {
    if (variants.length <= 1) return;
    setVariants((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    const parsedPrice = Number(basePrice);
    const parsedWeight = Number(weightGram);
    if (
      !name.trim() ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0 ||
      !Number.isFinite(parsedWeight) ||
      parsedWeight <= 0
    ) {
      setError("Nama produk wajib diisi, harga IDR > 0, dan berat gram > 0.");
      return;
    }

    const validImages = images
      .map((img, idx) => ({
        imageUrl: img.imageUrl.trim(),
        altText: (img.altText || name).trim(),
        isPrimary: img.isPrimary,
        sortOrder: idx + 1,
      }))
      .filter((img) => img.imageUrl !== "");

    if (validImages.length < 1 || validImages.length > 5) {
      setError("Wajib mengunggah minimal 1 foto dan maksimal 5 foto produk.");
      return;
    }
    if (!validImages.some((img) => img.isPrimary)) {
      validImages[0].isPrimary = true;
    }

    if (
      variants.length === 0 ||
      variants.some((v) => !v.skuCode.trim() || !v.size.trim() || v.stockQty < 0)
    ) {
      setError("Setiap varian ukuran wajib memiliki kode SKU, ukuran, dan stok >= 0.");
      return;
    }

    const payloadInput: AdminProductInput = {
      categoryId,
      name: name.trim(),
      slug:
        slug.trim() ||
        name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, ""),
      description: description.trim() || name.trim(),
      gender,
      materialInfo: materialInfo.trim(),
      basePrice: parsedPrice,
      weightGram: parsedWeight,
      sizeChartTemplateId: sizeChartTemplateId || null,
      imageUrl: validImages.find((i) => i.isPrimary)?.imageUrl || validImages[0].imageUrl,
      images: validImages,
      variants,
    };

    if (!editingProduct) {
      payloadInput.isActive = true;
    }

    setIsSaving(true);
    try {
      const saved = editingProduct
        ? await adminService.updateProduct(editingProduct.id, payloadInput)
        : await adminService.createProduct(payloadInput);
      onSaved?.(saved);
      window.dispatchEvent(new CustomEvent("pumve:admin-product-saved", { detail: saved }));
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Gagal menyimpan produk.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      id="admin-product-form"
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-4"
    >
      {error ? (
        <div
          role="alert"
          className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-danger-fg)]"
        >
          {error}
        </div>
      ) : null}

      <Input
        label="Nama Artikel"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="PUMVE Panthera Heavyweight Tee"
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Slug URL"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          placeholder="panthera-heavyweight-tee"
        />
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="admin-prod-cat"
            className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
          >
            Kategori
          </label>
          <select
            id="admin-prod-cat"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="h-11 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
          >
            {categories.length > 0 ? (
              categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))
            ) : (
              <>
                <option value="baju">Baju</option>
                <option value="celana">Celana</option>
                <option value="jaket">Jaket</option>
                <option value="topi">Topi</option>
              </>
            )}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="admin-prod-gender"
            className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
          >
            Gender
          </label>
          <select
            id="admin-prod-gender"
            value={gender}
            onChange={(e) => setGender(e.target.value as GenderType)}
            className="h-11 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
          >
            <option value="UNISEX">UNISEX</option>
            <option value="MEN">PRIA</option>
            <option value="WOMEN">WANITA</option>
          </select>
        </div>
        <Input
          label="Harga Dasar (IDR)"
          type="number"
          min={1000}
          value={basePrice}
          onChange={(e) => setBasePrice(e.target.value)}
          className="tabular-nums"
        />
        <Input
          label="Berat Paket (Gram)"
          type="number"
          min={50}
          value={weightGram}
          onChange={(e) => setWeightGram(e.target.value)}
          className="tabular-nums"
        />
      </div>

      <Input
        label="Material & Spesifikasi"
        value={materialInfo}
        onChange={(e) => setMaterialInfo(e.target.value)}
      />

      {/* Template Size Chart Picker */}
      <div className="flex flex-col gap-2 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-3">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="admin-prod-size-chart"
            className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
          >
            Template Size Chart
          </label>
          <select
            id="admin-prod-size-chart"
            value={sizeChartTemplateId}
            onChange={(e) => setSizeChartTemplateId(e.target.value)}
            className="h-10 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-ink)]"
          >
            <option value="">Tanpa Size Chart Template</option>
            {sizeCharts.map((tmpl) => (
              <option key={tmpl.id} value={tmpl.id}>
                {tmpl.name} ({tmpl.rows.length} ukuran)
              </option>
            ))}
          </select>
        </div>

        {selectedTemplate ? (
          <div className="overflow-x-auto border border-[var(--color-hairline)] bg-[var(--color-surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)] font-mono uppercase text-[var(--color-ink-muted)]">
                  {selectedTemplate.columns.map((col, i) => (
                    <th key={i} className="px-2.5 py-1.5">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)] tabular-nums">
                {selectedTemplate.rows.slice(0, 4).map((row, rIdx) => (
                  <tr key={rIdx}>
                    {selectedTemplate.columns.map((_, cIdx) => (
                      <td key={cIdx} className="px-2.5 py-1.5 text-[var(--color-ink)]">
                        {row[cIdx] ?? "-"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {/* Multi-Image Upload (1–5 photos) */}
      <div className="flex flex-col gap-3 border border-[var(--color-hairline)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
              GALERI FOTO PRODUK ({images.length}/5 FOTO)
            </p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              Unggah 1–5 foto (disarankan 3 foto: tampak depan, belakang, dan detail kain).
            </p>
          </div>
          {images.length < 5 ? (
            <Button
              type="button"
              variant="outline"
              size="compact"
              onClick={handleAddImageSlot}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>TAMBAH FOTO</span>
            </Button>
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          {images.map((img, idx) => (
            <div
              key={idx}
              className="flex flex-col gap-2 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold uppercase text-[var(--color-ink)]">
                  Foto #{idx + 1}{" "}
                  {img.isPrimary ? (
                    <span className="ml-1 rounded-[2px] bg-[var(--color-ink)] px-1.5 py-0.5 text-xs text-[var(--color-inverse)]">
                      UTAMA
                    </span>
                  ) : null}
                </span>
                <div className="flex items-center gap-1.5">
                  {!img.isPrimary ? (
                    <button
                      type="button"
                      onClick={() => handleSetPrimaryImage(idx)}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-2 py-1 font-mono text-xs font-semibold hover:border-[var(--color-border-strong)] cursor-pointer"
                    >
                      <Star className="h-3 w-3" strokeWidth={1.5} />
                      <span>Jadikan Utama</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label="Geser foto ke atas"
                    disabled={idx === 0}
                    onClick={() => handleMoveImage(idx, -1)}
                    className="inline-flex h-7 w-7 items-center justify-center border border-[var(--color-control-border)] bg-[var(--color-surface)] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="h-3 w-3" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    aria-label="Geser foto ke bawah"
                    disabled={idx === images.length - 1}
                    onClick={() => handleMoveImage(idx, 1)}
                    className="inline-flex h-7 w-7 items-center justify-center border border-[var(--color-control-border)] bg-[var(--color-surface)] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="h-3 w-3" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus foto ${idx + 1}`}
                    disabled={images.length <= 1}
                    onClick={() => handleRemoveImage(idx)}
                    className="inline-flex h-7 w-7 items-center justify-center border border-[var(--color-control-border)] bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-danger-fg)] disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              <ImageUploadField
                label={`URL / Unggah Foto #${idx + 1}`}
                value={img.imageUrl}
                onChange={(url) => {
                  setImages((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, imageUrl: url } : item))
                  );
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="admin-prod-desc"
          className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
        >
          Deskripsi Produk
        </label>
        <textarea
          id="admin-prod-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
        />
      </div>

      <div className="border-t border-[var(--color-hairline)] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
            VARIAN UKURAN &amp; STOK SKU
          </p>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={applyAllSizePreset}
              className="rounded-[2px] border border-[var(--color-control-border)] px-2 py-1 font-mono text-xs font-semibold hover:border-[var(--color-border-strong)] cursor-pointer"
            >
              Preset ALL SIZE
            </button>
            <button
              type="button"
              onClick={addCustomVariantRow}
              className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--color-control-border)] px-2 py-1 font-mono text-xs font-semibold hover:border-[var(--color-border-strong)] cursor-pointer"
            >
              <Plus className="h-3 w-3" strokeWidth={1.5} />
              <span>Ukuran</span>
            </button>
          </div>
        </div>

        <div className="mt-2.5 flex flex-col gap-2">
          {variants.map((v, idx) => (
            <div
              key={`${v.id ?? "new"}-${idx}`}
              className="grid grid-cols-12 items-center gap-2 border border-[var(--color-hairline)] p-2.5"
            >
              <input
                type="text"
                aria-label={`Ukuran ${idx + 1}`}
                value={v.size}
                onChange={(e) => {
                  const next = [...variants];
                  next[idx] = { ...v, size: e.target.value.toUpperCase() };
                  setVariants(next);
                }}
                className="col-span-3 h-9 rounded-[2px] border border-[var(--color-control-border)] px-2 font-mono text-xs font-bold uppercase"
                placeholder="Size"
              />
              <input
                type="text"
                aria-label={`SKU ${v.size}`}
                value={v.skuCode}
                onChange={(e) => {
                  const next = [...variants];
                  next[idx] = { ...v, skuCode: e.target.value };
                  setVariants(next);
                }}
                className="col-span-4 h-9 rounded-[2px] border border-[var(--color-control-border)] px-2 font-mono text-xs"
                placeholder="SKU Code"
              />
              <input
                type="text"
                aria-label={`Warna ${v.size}`}
                value={v.colorName}
                onChange={(e) => {
                  const next = [...variants];
                  next[idx] = { ...v, colorName: e.target.value };
                  setVariants(next);
                }}
                className="col-span-2 h-9 rounded-[2px] border border-[var(--color-control-border)] px-2 text-xs"
                placeholder="Warna"
              />
              <input
                type="number"
                min={0}
                aria-label={`Stok ${v.size}`}
                value={v.stockQty}
                onChange={(e) => {
                  const next = [...variants];
                  next[idx] = { ...v, stockQty: Math.max(0, Number(e.target.value) || 0) };
                  setVariants(next);
                }}
                className="col-span-2 h-9 rounded-[2px] border border-[var(--color-control-border)] px-2 font-mono text-xs tabular-nums"
              />
              <button
                type="button"
                aria-label="Hapus varian"
                disabled={variants.length <= 1}
                onClick={() => removeVariantRow(idx)}
                className="col-span-1 inline-flex h-9 items-center justify-center text-[var(--color-ink-muted)] hover:text-[var(--color-danger-fg)] disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-[var(--color-hairline)] pt-4">
        <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
          BATAL
        </Button>
        <Button type="submit" variant="primary" isLoading={isSaving}>
          SIMPAN PRODUK
        </Button>
      </div>
    </form>
  );
}

export function AdminProductDrawer() {
  const { activeOverlay, payload, closeOverlay } = useOverlay();
  const isOpen = activeOverlay === "OV08";

  const editingProduct = (payload?.product as Product | undefined) ?? undefined;
  const initialCategories = Array.isArray(payload?.categories)
    ? (payload.categories as Category[])
    : [];
  const initialSizeCharts = Array.isArray(payload?.sizeCharts)
    ? (payload.sizeCharts as SizeChartTemplate[])
    : [];
  const onSaved = payload?.onSaved as ((p: Product) => void) | undefined;

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={closeOverlay}
      title={editingProduct ? "EDIT PRODUK & MATRIKS SKU" : "TAMBAH PRODUK BARU"}
      subtitle="Atur kategori, gender, template size chart, 1–5 foto produk, dan varian ukuran SKU."
      widthClass="w-full max-w-[600px]"
    >
      {isOpen ? (
        <AdminProductForm
          key={editingProduct?.id ?? "new-product"}
          editingProduct={editingProduct}
          initialCategories={initialCategories}
          initialSizeCharts={initialSizeCharts}
          onSaved={onSaved}
          onClose={closeOverlay}
        />
      ) : null}
    </SlideOverDrawer>
  );
}
