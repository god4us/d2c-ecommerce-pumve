"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { useOverlay } from "@/contexts/OverlayContext";
import { adminService } from "@/services/adminService";
import type { AdminDropInput } from "@/types/admin";
import type { Product } from "@/types/catalog";
import type { DropCampaign } from "@/types/drop";

function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function AdminDropForm({
  editingDrop,
  allProducts,
  onSaved,
  onClose,
}: {
  editingDrop?: DropCampaign;
  allProducts: Product[];
  onSaved?: (drop: DropCampaign) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(
    () => editingDrop?.title ?? "CHAPTER 02 — MONOLITH FIRST DROP"
  );
  const [slug, setSlug] = useState(() => editingDrop?.slug ?? "chapter-02-monolith");
  const [campaignImageUrl, setCampaignImageUrl] = useState(
    () => editingDrop?.posterUrl || editingDrop?.bannerUrl || "/images/editorial/p1_w001.png"
  );
  const [description, setDescription] = useState(
    () =>
      editingDrop?.description ??
      "Promo diskon 50% untuk 3 pembeli tercepat maksimal 1 pcs per akun."
  );
  const [launchAt, setLaunchAt] = useState(() =>
    editingDrop ? toLocalInputValue(editingDrop.launchAt) : toLocalInputValue(new Date().toISOString())
  );
  const [endsAt, setEndsAt] = useState(() =>
    editingDrop
      ? toLocalInputValue(editingDrop.endsAt)
      : toLocalInputValue(new Date(Date.now() + 3 * 86_400_000).toISOString())
  );
  const [discountPercent, setDiscountPercent] = useState(() =>
    String(editingDrop?.discountPercent ?? 50)
  );
  const [maxQuota, setMaxQuota] = useState(() => String(editingDrop?.maxQuota ?? 3));
  const [maxQtyPerUser, setMaxQtyPerUser] = useState(() =>
    String(editingDrop?.maxQtyPerUser ?? 1)
  );
  const [isActive, setIsActive] = useState(() => editingDrop?.isActive ?? true);
  const [productIds, setProductIds] = useState<string[]>(() =>
    editingDrop
      ? editingDrop.productIds
      : allProducts.filter((p) => p.isFirstDropEligible).map((p) => p.id)
  );
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const toggleProduct = (id: string) => {
    setProductIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!title.trim() || !slug.trim() || !launchAt || !endsAt) {
      setError("Judul, slug, dan jadwal rilis wajib diisi.");
      return;
    }

    const visualUrl = campaignImageUrl.trim() || "/images/editorial/p1_w001.png";
    const input: AdminDropInput = {
      title: title.trim(),
      slug: slug.trim(),
      posterUrl: visualUrl,
      bannerUrl: visualUrl,
      description: description.trim(),
      launchAt: new Date(launchAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      discountPercent: Math.max(1, Math.min(90, Number(discountPercent) || 50)),
      maxQuota: Math.max(1, Number(maxQuota) || 3),
      maxQtyPerUser: Math.max(1, Number(maxQtyPerUser) || 1),
      isActive,
      productIds,
    };

    setIsSaving(true);
    try {
      const saved = editingDrop
        ? await adminService.updateDrop(editingDrop.id, input)
        : await adminService.createDrop(input);
      onSaved?.(saved);
      window.dispatchEvent(new CustomEvent("pumve:admin-drop-saved", { detail: saved }));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan drop campaign.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form id="admin-drop-form" onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      {error ? (
        <div
          role="alert"
          className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-danger-fg)]"
        >
          {error}
        </div>
      ) : null}

      <Input label="Judul Campaign" value={title} onChange={(e) => setTitle(e.target.value)} />
      <Input label="Slug URL" value={slug} onChange={(e) => setSlug(e.target.value)} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Jadwal Rilis"
          type="datetime-local"
          value={launchAt}
          onChange={(e) => setLaunchAt(e.target.value)}
        />
        <Input
          label="Berakhir Pada"
          type="datetime-local"
          value={endsAt}
          onChange={(e) => setEndsAt(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Input
          label="Diskon (%)"
          type="number"
          min={1}
          max={90}
          value={discountPercent}
          onChange={(e) => setDiscountPercent(e.target.value)}
          className="tabular-nums"
        />
        <Input
          label="Kuota Slot"
          type="number"
          min={1}
          value={maxQuota}
          onChange={(e) => setMaxQuota(e.target.value)}
          className="tabular-nums"
        />
        <Input
          label="Maks/Akun"
          type="number"
          min={1}
          value={maxQtyPerUser}
          onChange={(e) => setMaxQtyPerUser(e.target.value)}
          className="tabular-nums"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <ImageUploadField
          label="Gambar Visual Campaign (Upload / URL)"
          value={campaignImageUrl}
          onChange={setCampaignImageUrl}
        />
        <p className="text-xs text-[var(--color-ink-muted)]">
          Tampil di blok First-Drop Halaman Utama &amp; halaman /drops.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="admin-drop-desc"
          className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
        >
          Deskripsi Campaign
        </label>
        <textarea
          id="admin-drop-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
        />
      </div>

      <label className="flex items-center gap-2 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-3 text-xs font-semibold cursor-pointer">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="h-4 w-4 accent-[var(--color-ink)]"
        />
        <span>Aktifkan Campaign Ini di Storefront</span>
      </label>

      {allProducts.length > 0 ? (
        <div className="border-t border-[var(--color-hairline)] pt-3">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
            PILIH ARTIKEL DROP ({productIds.length})
          </p>
          <div className="mt-2 flex max-h-52 flex-col gap-1.5 overflow-y-auto">
            {allProducts.map((p) => (
              <label
                key={p.id}
                className="flex items-center justify-between gap-2 border border-[var(--color-hairline)] px-3 py-2 text-xs cursor-pointer hover:bg-[var(--color-surface-muted)]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={productIds.includes(p.id)}
                    onChange={() => toggleProduct(p.id)}
                    className="h-4 w-4 accent-[var(--color-ink)]"
                  />
                  <span className="truncate font-medium text-[var(--color-ink)]">{p.name}</span>
                </span>
                <span className="font-mono text-[var(--color-ink-muted)] shrink-0">
                  {p.categoryName}
                </span>
              </label>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex justify-end gap-2 border-t border-[var(--color-hairline)] pt-4">
        <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
          BATAL
        </Button>
        <Button type="submit" variant="primary" isLoading={isSaving}>
          SIMPAN CAMPAIGN
        </Button>
      </div>
    </form>
  );
}

export function AdminDropDrawer() {
  const { activeOverlay, payload, closeOverlay } = useOverlay();
  const isOpen = activeOverlay === "OV13";

  const editingDrop = (payload?.drop as DropCampaign | undefined) ?? undefined;
  const allProducts = Array.isArray(payload?.products) ? (payload.products as Product[]) : [];
  const onSaved = payload?.onSaved as ((drop: DropCampaign) => void) | undefined;

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={closeOverlay}
      title={editingDrop ? "EDIT FIRST-DROP CAMPAIGN" : "BUAT FIRST-DROP CAMPAIGN"}
      subtitle="Konfigurasi jadwal server, kuota pembeli tercepat, dan artikel drop."
      widthClass="w-full max-w-[540px]"
    >
      {isOpen ? (
        <AdminDropForm
          key={editingDrop?.id ?? "new-drop"}
          editingDrop={editingDrop}
          allProducts={allProducts}
          onSaved={onSaved}
          onClose={closeOverlay}
        />
      ) : null}
    </SlideOverDrawer>
  );
}
