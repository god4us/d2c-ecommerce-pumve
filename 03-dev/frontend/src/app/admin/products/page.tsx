"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Edit3, Plus, Ruler, Search, Tag, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useAuth } from "@/contexts/AuthContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatIDR } from "@/lib/format";
import { adminService } from "@/services/adminService";
import type { Category, GenderType, Product, SizeChartTemplate } from "@/types/catalog";

export default function AdminProductsPage() {
  const { isAdmin } = useAuth();
  const { openOverlay } = useOverlay();

  const [activeTab, setActiveTab] = useState<"products" | "taxonomy">("products");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sizeCharts, setSizeCharts] = useState<SizeChartTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [genderFilter, setGenderFilter] = useState<GenderType | "ALL">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "SOLD_OUT">("ALL");

  // Delete product confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [isDeletingProd, setIsDeletingProd] = useState(false);

  // Category state
  const [newCatName, setNewCatName] = useState("");
  const [catError, setCatError] = useState("");
  const [isSavingCat, setIsSavingCat] = useState(false);

  // Size chart editor state
  const [scModalOpen, setScModalOpen] = useState(false);
  const [editingSc, setEditingSc] = useState<SizeChartTemplate | null>(null);
  const [scName, setScName] = useState("");
  const [scNotes, setScNotes] = useState("");
  const [scColumns, setScColumns] = useState<string[]>([
    "Ukuran",
    "Lebar Dada (cm)",
    "Panjang Badan (cm)",
  ]);
  const [scRows, setScRows] = useState<string[][]>([
    ["S", "56", "68"],
    ["M", "59", "71"],
  ]);
  const [scError, setScError] = useState("");
  const [isSavingSc, setIsSavingSc] = useState(false);

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setError("");
    try {
      const [pList, cList, scList] = await Promise.all([
        adminService.listProducts(),
        adminService.listCategories().catch(() => [] as Category[]),
        adminService.listSizeCharts().catch(() => [] as SizeChartTemplate[]),
      ]);
      setProducts(pList);
      setCategories(cList);
      setSizeCharts(scList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat produk admin.");
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  useEffect(() => {
    const onSaved = () => void loadData();
    window.addEventListener("pumve:admin-product-saved", onSaved);
    return () => window.removeEventListener("pumve:admin-product-saved", onSaved);
  }, [loadData]);

  const handleConfirmDeleteProduct = async () => {
    if (!deleteTarget) return;
    setIsDeletingProd(true);
    setNotice("");
    setError("");
    try {
      const res = await adminService.deleteProduct(deleteTarget.id);
      setNotice(res.message);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus/mengarsipkan produk.");
    } finally {
      setIsDeletingProd(false);
    }
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    setCatError("");
    if (newCatName.trim().length < 2) {
      setCatError("Nama kategori minimal 2 karakter.");
      return;
    }
    setIsSavingCat(true);
    try {
      await adminService.createCategory({ name: newCatName.trim() });
      setNewCatName("");
      await loadData();
    } catch (err) {
      setCatError(err instanceof Error ? err.message : "Gagal menambah kategori.");
    } finally {
      setIsSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    setCatError("");
    try {
      await adminService.deleteCategory(cat.id);
      await loadData();
    } catch (err) {
      setCatError(err instanceof Error ? err.message : "Gagal menghapus kategori.");
    }
  };

  const openCreateSizeChart = () => {
    setEditingSc(null);
    setScName("");
    setScNotes("Toleransi jahitan 1–2 cm.");
    setScColumns(["Ukuran", "Lebar Dada (cm)", "Panjang Badan (cm)"]);
    setScRows([
      ["S", "56", "68"],
      ["M", "59", "71"],
      ["L", "62", "74"],
      ["XL", "65", "77"],
    ]);
    setScError("");
    setScModalOpen(true);
  };

  const openEditSizeChart = (tmpl: SizeChartTemplate) => {
    setEditingSc(tmpl);
    setScName(tmpl.name);
    setScNotes(tmpl.notes);
    setScColumns([...tmpl.columns]);
    setScRows(tmpl.rows.map((r) => [...r]));
    setScError("");
    setScModalOpen(true);
  };

  const handleAddScColumn = () => {
    setScColumns((prev) => [...prev, "Dimensi Baru (cm)"]);
    setScRows((prev) => prev.map((r) => [...r, "-"]));
  };

  const handleRemoveScColumn = (colIdx: number) => {
    if (scColumns.length <= 2) return;
    setScColumns((prev) => prev.filter((_, i) => i !== colIdx));
    setScRows((prev) => prev.map((r) => r.filter((_, i) => i !== colIdx)));
  };

  const handleAddScRow = () => {
    setScRows((prev) => [...prev, scColumns.map((_, i) => (i === 0 ? "ALL SIZE" : "-"))]);
  };

  const handleRemoveScRow = (rowIdx: number) => {
    if (scRows.length <= 1) return;
    setScRows((prev) => prev.filter((_, i) => i !== rowIdx));
  };

  const handleSaveSizeChart = async (e: FormEvent) => {
    e.preventDefault();
    setScError("");
    if (scName.trim().length < 2) {
      setScError("Nama template size chart minimal 2 karakter.");
      return;
    }
    if (scColumns.some((c) => !c.trim()) || scColumns.length < 2) {
      setScError("Minimal 2 kolom ukuran dan semua nama kolom wajib diisi.");
      return;
    }
    if (scRows.length < 1 || scRows.some((r) => !r[0]?.trim())) {
      setScError("Minimal 1 baris ukuran dan kolom pertama (Ukuran) wajib diisi.");
      return;
    }

    setIsSavingSc(true);
    try {
      const payload = {
        name: scName.trim(),
        notes: scNotes.trim(),
        columns: scColumns.map((c) => c.trim()),
        rows: scRows.map((r) => scColumns.map((_, idx) => (r[idx] ?? "").trim())),
      };
      if (editingSc) {
        await adminService.updateSizeChart(editingSc.id, payload);
        setNotice(`Template size chart "${payload.name}" diperbarui.`);
      } else {
        await adminService.createSizeChart(payload);
        setNotice(`Template size chart "${payload.name}" berhasil dibuat.`);
      }
      setScModalOpen(false);
      await loadData();
    } catch (err) {
      setScError(err instanceof Error ? err.message : "Gagal menyimpan template size chart.");
    } finally {
      setIsSavingSc(false);
    }
  };

  const handleDeleteSizeChart = async (tmpl: SizeChartTemplate) => {
    setScError("");
    try {
      await adminService.deleteSizeChart(tmpl.id);
      setNotice(`Template "${tmpl.name}" dihapus.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus template size chart.");
    }
  };

  const allVariants = products.flatMap((p) => p.variants);
  const totalActiveSkus = allVariants.length;
  const lowStockSkus = allVariants.filter((v) => v.stockQty <= 3).length;
  const soldOutProducts = products.filter((p) => p.isSoldOut).length;

  const filtered = products.filter((p) => {
    if (genderFilter !== "ALL" && p.gender !== genderFilter) return false;
    if (categoryFilter !== "ALL" && p.categorySlug !== categoryFilter && p.categoryId !== categoryFilter) {
      return false;
    }
    if (statusFilter === "ACTIVE" && (!p.isActive || p.isSoldOut)) return false;
    if (statusFilter === "SOLD_OUT" && !p.isSoldOut) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        p.variants.some((v) => v.skuCode.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <AdminShell activeSection="products">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-hairline)] pb-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              INVENTORI, KATEGORI &amp; SIZE CHART
            </p>
            <h1 className="font-display-section mt-1 text-[var(--color-ink)]">
              PRODUK &amp; KATEGORI
            </h1>
          </div>
          {activeTab === "products" ? (
            <Button
              type="button"
              variant="primary"
              onClick={() => openOverlay("OV08", { categories, sizeCharts })}
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              <span>TAMBAH PRODUK</span>
            </Button>
          ) : (
            <Button type="button" variant="primary" onClick={openCreateSizeChart}>
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              <span>BUAT TEMPLATE SIZE CHART</span>
            </Button>
          )}
        </div>

        {/* 2 Clean Tabs */}
        <div className="grid max-w-md grid-cols-2 border border-[var(--color-hairline)]">
          <button
            type="button"
            onClick={() => setActiveTab("products")}
            className={`h-11 font-mono text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer ${
              activeTab === "products"
                ? "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                : "bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
            }`}
          >
            Daftar Produk ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("taxonomy")}
            className={`h-11 font-mono text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer ${
              activeTab === "taxonomy"
                ? "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                : "bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
            }`}
          >
            Kategori &amp; Size Chart
          </button>
        </div>

        {notice ? (
          <div className="border border-[var(--color-success-fg)]/30 bg-[var(--color-success-bg)] px-4 py-3 text-xs font-medium text-[var(--color-success-fg)]">
            {notice}
          </div>
        ) : null}

        {error ? (
          <div className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-4 text-xs text-[var(--color-danger-fg)]">
            {error}
          </div>
        ) : null}

        {activeTab === "products" ? (
          <>
            {/* KPI Strip */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
                <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
                  TOTAL SKU AKTIF
                </p>
                <p className="mt-1.5 text-2xl font-bold text-[var(--color-ink)] tabular-nums">
                  {totalActiveSkus}
                </p>
              </div>
              <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
                <p className="font-mono text-xs uppercase text-[var(--color-warning-fg)]">
                  STOK MENIPIS (≤ 3 PCS)
                </p>
                <p className="mt-1.5 text-2xl font-bold text-[var(--color-warning-fg)] tabular-nums">
                  {lowStockSkus}
                </p>
              </div>
              <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
                <p className="font-mono text-xs uppercase text-[var(--color-danger-fg)]">
                  PRODUK SOLD OUT
                </p>
                <p className="mt-1.5 text-2xl font-bold text-[var(--color-danger-fg)] tabular-nums">
                  {soldOutProducts}
                </p>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="grid grid-cols-1 gap-3 border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4 md:grid-cols-4">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-ink-muted)]"
                  strokeWidth={1.5}
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama produk / kode SKU..."
                  className="h-10 w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] pl-9 pr-3 text-xs"
                />
              </div>

              <select
                aria-label="Filter Gender"
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value as GenderType | "ALL")}
                className="h-10 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs font-semibold"
              >
                <option value="ALL">Semua Gender</option>
                <option value="UNISEX">UNISEX</option>
                <option value="MEN">PRIA</option>
                <option value="WOMEN">WANITA</option>
              </select>

              <select
                aria-label="Filter Kategori"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-10 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs font-semibold"
              >
                <option value="ALL">Semua Kategori</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "SOLD_OUT")}
                className="h-10 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs font-semibold"
              >
                <option value="ALL">Semua Status</option>
                <option value="ACTIVE">Tersedia</option>
                <option value="SOLD_OUT">Sold Out</option>
              </select>
            </div>

            {/* SKU Matrix Table */}
            {isLoading ? (
              <div className="h-64 animate-pulse bg-[var(--color-surface)]" />
            ) : filtered.length === 0 ? (
              <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
                <p className="text-sm font-semibold text-[var(--color-ink)]">
                  Tidak ada produk yang cocok dengan filter.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-[var(--color-hairline)] bg-[var(--color-surface)]">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)] font-mono uppercase text-[var(--color-ink-muted)]">
                      <th className="px-4 py-3">ARTIKEL &amp; KATEGORI</th>
                      <th className="px-3 py-3">GENDER</th>
                      <th className="px-3 py-3">HARGA</th>
                      <th className="px-3 py-3">STOK VARIAN UKURAN</th>
                      <th className="px-3 py-3">STATUS</th>
                      <th className="px-4 py-3 text-right">AKSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {filtered.map((product) => (
                      <tr key={product.id} className="hover:bg-[var(--color-surface-muted)]/50">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[var(--color-ink)]">{product.name}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="rounded-[2px] border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--color-ink)]">
                              {product.categoryName}
                            </span>
                            <span className="font-mono text-xs text-[var(--color-ink-muted)]">
                              {product.images.length} foto
                            </span>
                            {product.sizeChartTemplate ? (
                              <span className="font-mono text-xs text-[var(--color-ink-muted)]">
                                • {product.sizeChartTemplate.name}
                              </span>
                            ) : null}
                            {product.isFirstDropEligible ? (
                              <span className="font-mono text-xs text-[var(--color-ink-muted)]">
                                • FIRST DROP
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 font-mono text-[var(--color-ink-secondary)]">
                          {product.gender === "MEN"
                            ? "PRIA"
                            : product.gender === "WOMEN"
                              ? "WANITA"
                              : "UNISEX"}
                        </td>
                        <td className="px-3 py-3.5 font-semibold text-[var(--color-ink)] tabular-nums">
                          {formatIDR(product.basePrice)}
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="flex flex-wrap gap-1.5 font-mono tabular-nums">
                            {product.variants.map((v) => (
                              <span
                                key={v.id}
                                className={`rounded-[2px] border px-2 py-0.5 text-xs ${
                                  v.stockQty === 0
                                    ? "border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] text-[var(--color-danger-fg)]"
                                    : v.stockQty <= 3
                                      ? "border-[var(--color-warning-fg)]/30 bg-[var(--color-warning-bg)] text-[var(--color-warning-fg)]"
                                      : "border-[var(--color-hairline)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]"
                                }`}
                              >
                                {v.size}: {v.stockQty}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          {!product.isActive ? (
                            <span className="rounded-[2px] border border-[var(--color-hairline)] px-2 py-0.5 font-mono text-xs text-[var(--color-ink-muted)]">
                              ARSIP
                            </span>
                          ) : product.isSoldOut ? (
                            <span className="rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-inverse)]">
                              SOLD OUT
                            </span>
                          ) : (
                            <span className="rounded-[2px] border border-[var(--color-success-fg)]/30 bg-[var(--color-success-bg)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-success-fg)]">
                              AKTIF
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="compact"
                              onClick={() =>
                                openOverlay("OV08", { product, categories, sizeCharts })
                              }
                            >
                              <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                              <span>EDIT</span>
                            </Button>
                            <Button
                              type="button"
                              variant="danger"
                              size="compact"
                              onClick={() => setDeleteTarget(product)}
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                              <span>HAPUS</span>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          /* Tab 2: Kategori & Size Chart */
          <div className="flex flex-col gap-6">
            {/* Dynamic Categories Manager */}
            <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-hairline)] pb-3">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-[var(--color-ink)]" strokeWidth={1.5} />
                  <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]">
                    KATEGORI PRODUK ({categories.length})
                  </h2>
                </div>

                <form
                  onSubmit={(e) => void handleCreateCategory(e)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Nama kategori baru (cth: Aksesoris)"
                    className="h-9 w-56 rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs"
                  />
                  <Button type="submit" variant="outline" size="compact" isLoading={isSavingCat}>
                    + KATEGORI BARU
                  </Button>
                </form>
              </div>

              {catError ? (
                <p role="alert" className="mt-2.5 text-xs font-medium text-[var(--color-danger-fg)]">
                  {catError}
                </p>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] px-3 py-1.5 text-xs"
                  >
                    <span className="font-semibold text-[var(--color-ink)]">{cat.name}</span>
                    <span className="font-mono text-[var(--color-ink-muted)]">/{cat.slug}</span>
                    <button
                      type="button"
                      aria-label={`Hapus kategori ${cat.name}`}
                      onClick={() => void handleDeleteCategory(cat)}
                      className="text-[var(--color-ink-muted)] hover:text-[var(--color-danger-fg)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Size Chart Templates Manager */}
            <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-hairline)] pb-3">
                <div className="flex items-center gap-2">
                  <Ruler className="h-4 w-4 text-[var(--color-ink)]" strokeWidth={1.5} />
                  <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]">
                    TEMPLATE SIZE CHART ({sizeCharts.length})
                  </h2>
                </div>
                <Button type="button" variant="outline" size="compact" onClick={openCreateSizeChart}>
                  + BUAT TEMPLATE SIZE CHART
                </Button>
              </div>

              {sizeCharts.length === 0 ? (
                <p className="mt-4 text-xs text-[var(--color-ink-muted)]">
                  Belum ada template size chart tersimpan.
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {sizeCharts.map((tmpl) => (
                    <div
                      key={tmpl.id}
                      className="flex flex-col justify-between gap-3 border border-[var(--color-hairline)] p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[var(--color-ink)]">
                            {tmpl.name}
                          </h3>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="compact"
                              onClick={() => openEditSizeChart(tmpl)}
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="danger"
                              size="compact"
                              onClick={() => void handleDeleteSizeChart(tmpl)}
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </Button>
                          </div>
                        </div>
                        {tmpl.notes ? (
                          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">{tmpl.notes}</p>
                        ) : null}

                        <div className="mt-3 overflow-x-auto border border-[var(--color-hairline)]">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)] font-mono uppercase text-[var(--color-ink-muted)]">
                                {tmpl.columns.map((col, idx) => (
                                  <th key={idx} className="px-2.5 py-1.5">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--color-hairline)] tabular-nums">
                              {tmpl.rows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {tmpl.columns.map((_, cIdx) => (
                                    <td key={cIdx} className="px-2.5 py-1.5 text-[var(--color-ink)]">
                                      {row[cIdx] ?? "-"}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Delete / Archive Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="HAPUS / ARSIPKAN PRODUK"
        subtitle={deleteTarget?.name}
        maxWidthClass="max-w-md"
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[var(--color-ink-secondary)]">
            Produk yang belum pernah dipesan akan dihapus permanen. Jika produk sudah memiliki
            riwayat transaksi, sistem otomatis mengarsipkan produk agar data pesanan tetap aman.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeletingProd}
            >
              BATAL
            </Button>
            <Button
              type="button"
              variant="primary"
              isLoading={isDeletingProd}
              onClick={() => void handleConfirmDeleteProduct()}
            >
              YA, PROSES HAPUS
            </Button>
          </div>
        </div>
      </Modal>

      {/* Create / Edit Size Chart Template Modal */}
      <Modal
        isOpen={scModalOpen}
        onClose={() => setScModalOpen(false)}
        title={editingSc ? "EDIT TEMPLATE SIZE CHART" : "BUAT TEMPLATE SIZE CHART"}
        subtitle="Atur kolom pengukuran dinamis sesuai jenis produk (baju, celana, jaket, topi)."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveSizeChart(e)} className="flex flex-col gap-4">
          {scError ? (
            <div
              role="alert"
              className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--color-danger-fg)]"
            >
              {scError}
            </div>
          ) : null}

          <Input
            label="Nama Template Size Chart"
            value={scName}
            onChange={(e) => setScName(e.target.value)}
            placeholder="cth: Celana Wide / Baggy"
          />

          <Input
            label="Catatan Pengukuran"
            value={scNotes}
            onChange={(e) => setScNotes(e.target.value)}
            placeholder="Toleransi jahitan 1–2 cm."
          />

          <div className="flex flex-col gap-2 border border-[var(--color-hairline)] p-3">
            <div className="flex items-center justify-between">
              <p className="font-mono text-xs font-semibold uppercase text-[var(--color-ink-muted)]">
                KOLOM TABEL ({scColumns.length})
              </p>
              <Button type="button" variant="outline" size="compact" onClick={handleAddScColumn}>
                + TAMBAH KOLOM
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {scColumns.map((col, cIdx) => (
                <div key={cIdx} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={col}
                    onChange={(e) =>
                      setScColumns((prev) =>
                        prev.map((item, i) => (i === cIdx ? e.target.value : item))
                      )
                    }
                    className="h-9 flex-1 rounded-[2px] border border-[var(--color-control-border)] px-2.5 text-xs"
                    placeholder={`Kolom ${cIdx + 1}`}
                  />
                  <button
                    type="button"
                    aria-label={`Hapus kolom ${cIdx + 1}`}
                    disabled={scColumns.length <= 2}
                    onClick={() => handleRemoveScColumn(cIdx)}
                    className="inline-flex h-9 w-9 items-center justify-center border border-[var(--color-control-border)] text-[var(--color-ink-muted)] hover:text-[var(--color-danger-fg)] disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 border border-[var(--color-hairline)] p-3">
            <div className="flex items-center justify-between">
              <p className="font-mono text-xs font-semibold uppercase text-[var(--color-ink-muted)]">
                BARIS UKURAN ({scRows.length})
              </p>
              <Button type="button" variant="outline" size="compact" onClick={handleAddScRow}>
                + TAMBAH BARIS
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
                    {scColumns.map((col, idx) => (
                      <th key={idx} className="p-2 text-left font-mono text-xs uppercase">
                        {col || `Kolom ${idx + 1}`}
                      </th>
                    ))}
                    <th className="w-10 p-2" />
                  </tr>
                </thead>
                <tbody>
                  {scRows.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-[var(--color-hairline)]">
                      {scColumns.map((_, cIdx) => (
                        <td key={cIdx} className="p-1.5">
                          <input
                            type="text"
                            value={row[cIdx] ?? ""}
                            onChange={(e) =>
                              setScRows((prev) =>
                                prev.map((r, ri) =>
                                  ri === rIdx
                                    ? scColumns.map((__, ci) =>
                                        ci === cIdx ? e.target.value : (r[ci] ?? "")
                                      )
                                    : r
                                )
                              )
                            }
                            className="h-8 w-full min-w-[70px] rounded-[2px] border border-[var(--color-control-border)] px-2 text-xs"
                          />
                        </td>
                      ))}
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          aria-label={`Hapus baris ${rIdx + 1}`}
                          disabled={scRows.length <= 1}
                          onClick={() => handleRemoveScRow(rIdx)}
                          className="text-[var(--color-ink-muted)] hover:text-[var(--color-danger-fg)] disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--color-hairline)] pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setScModalOpen(false)}
              disabled={isSavingSc}
            >
              BATAL
            </Button>
            <Button type="submit" variant="primary" isLoading={isSavingSc}>
              SIMPAN TEMPLATE
            </Button>
          </div>
        </form>
      </Modal>
    </AdminShell>
  );
}
