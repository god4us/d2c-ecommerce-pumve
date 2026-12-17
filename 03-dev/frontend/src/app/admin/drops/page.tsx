"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Edit3, ExternalLink, Flame, Plus, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { DropQuotaMeter } from "@/components/drop/DropQuotaMeter";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatDateWIB, formatIDR } from "@/lib/format";
import { adminService } from "@/services/adminService";
import type { Product } from "@/types/catalog";
import type { DropCampaign } from "@/types/drop";

export default function AdminDropsPage() {
  const { isAdmin } = useAuth();
  const { openOverlay } = useOverlay();

  const [drops, setDrops] = useState<DropCampaign[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setError("");
    try {
      const [dList, pList] = await Promise.all([
        adminService.listDrops(),
        adminService.listProducts(),
      ]);
      setDrops(dList);
      setProducts(pList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data First-Drop Campaign.");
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
    window.addEventListener("pumve:admin-drop-saved", onSaved);
    return () => window.removeEventListener("pumve:admin-drop-saved", onSaved);
  }, [loadData]);

  const handleDeleteDrop = async (id: string) => {
    setError("");
    try {
      await adminService.deleteDrop(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus First-Drop Campaign.");
    }
  };

  return (
    <AdminShell activeSection="drops">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-hairline)] pb-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              JADWAL RILIS, KUOTA DISKON &amp; ARTIKEL TERPILIH
            </p>
            <h1 className="font-display-section mt-1 text-[var(--color-ink)]">
              FIRST-DROP CAMPAIGN
            </h1>
          </div>

          <Button
            type="button"
            variant="primary"
            onClick={() => openOverlay("OV13", { products })}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            <span>BUAT CAMPAIGN DROP</span>
          </Button>
        </div>

        {error ? (
          <div
            role="alert"
            className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-4 text-xs text-[var(--color-danger-fg)]"
          >
            {error}
          </div>
        ) : null}

        {isLoading ? (
          <div className="h-56 animate-pulse bg-[var(--color-surface)]" />
        ) : drops.length === 0 ? (
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Belum ada First-Drop Campaign terdaftar.
            </p>
            <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
              Buat campaign baru untuk menjadwalkan rilis terbatas berikutnya di Homepage dan halaman
              First-Drop.
            </p>
          </div>
        ) : (
          <section className="flex flex-col gap-4">
            {drops.map((drop) => {
              const dropProducts = products.filter((p) => drop.productIds.includes(p.id));
              return (
                <article
                  key={drop.id}
                  className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-hairline)] pb-4">
                    <div className="flex items-start gap-4">
                      <div className="relative hidden h-20 w-16 shrink-0 overflow-hidden border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] sm:block">
                        <Image
                          src={drop.posterUrl || "/images/editorial/p1_w001.png"}
                          alt={drop.title}
                          fill
                          sizes="64px"
                          className="object-cover"
                        />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Flame className="h-4 w-4 text-[var(--color-ink)]" strokeWidth={1.5} />
                          <span className="rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-inverse)]">
                            {drop.status === "LIVE"
                              ? "LIVE"
                              : drop.status === "UPCOMING"
                                ? "TERJADWAL"
                                : "SELESAI"}
                          </span>
                          {drop.isQuotaExhausted ? (
                            <span className="rounded-[2px] border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-ink)]">
                              KUOTA HABIS
                            </span>
                          ) : null}
                          {!drop.isActive ? (
                            <span className="rounded-[2px] border border-[var(--color-hairline)] px-2 py-0.5 font-mono text-xs text-[var(--color-ink-muted)]">
                              NONAKTIF
                            </span>
                          ) : null}
                          <span className="font-mono text-xs text-[var(--color-ink-muted)]">
                            /{drop.slug}
                          </span>
                        </div>
                        <h2 className="mt-2 text-base font-bold text-[var(--color-ink)]">
                          {drop.title}
                        </h2>
                        <p className="mt-1 font-mono text-xs text-[var(--color-ink-muted)]">
                          Rilis: {formatDateWIB(drop.launchAt)} • Berakhir:{" "}
                          {formatDateWIB(drop.endsAt)} • Diskon {drop.discountPercent}% • Maks.{" "}
                          {drop.maxQtyPerUser} pcs/akun
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/drops/${encodeURIComponent(drop.slug)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Button type="button" variant="outline" size="compact">
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>PREVIEW DI TAB BARU</span>
                        </Button>
                      </Link>
                      <Button
                        type="button"
                        variant="primary"
                        size="compact"
                        onClick={() => openOverlay("OV13", { drop, products })}
                      >
                        <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>EDIT</span>
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="compact"
                        onClick={() => void handleDeleteDrop(drop.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>HAPUS</span>
                      </Button>
                    </div>
                  </div>

                  <div className="mt-4">
                    <DropQuotaMeter
                      maxQuota={drop.maxQuota}
                      remainingQuota={drop.remainingQuota}
                      maxQtyPerUser={drop.maxQtyPerUser}
                    />
                  </div>

                  <div className="mt-4">
                    <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
                      ARTIKEL TERKAIT ({dropProducts.length})
                    </p>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {dropProducts.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between border border-[var(--color-hairline)] px-3 py-2 text-xs"
                        >
                          <span className="truncate font-medium text-[var(--color-ink)]">
                            {p.name}
                          </span>
                          <span className="shrink-0 font-mono text-[var(--color-ink-muted)] tabular-nums">
                            {formatIDR(p.basePrice)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </AdminShell>
  );
}
