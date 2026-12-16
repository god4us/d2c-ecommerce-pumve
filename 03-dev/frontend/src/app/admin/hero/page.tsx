"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import { adminService } from "@/services/adminService";
import type { HeroBannerConfig } from "@/types/admin";

const DEFAULT_HERO: HeroBannerConfig = {
  eyebrow: "PUMVE STUDIO INDONESIA",
  title: "Koleksi Terbaru",
  subtitle:
    "Rilis resmi langsung dari studio PUMVE. Siluet monokrom heavyweight dengan konstruksi garmen presisi.",
  imageUrl: "/images/editorial/p1_w001.png",
};

export default function AdminHeroPage() {
  const { isAdmin } = useAuth();
  const [form, setForm] = useState<HeroBannerConfig>(DEFAULT_HERO);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadHero = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setError("");
    try {
      const cfg = await adminService.getHero();
      setForm(cfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat pengaturan Hero Beranda.");
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadHero();
    }, 0);
    return () => clearTimeout(t);
  }, [loadHero]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!form.title.trim() || !form.imageUrl.trim()) {
      setError("Judul utama dan foto Hero Beranda wajib diisi.");
      return;
    }

    setIsSaving(true);
    try {
      const saved = await adminService.updateHero({
        eyebrow: form.eyebrow.trim() || "PUMVE STUDIO INDONESIA",
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        imageUrl: form.imageUrl.trim(),
      });
      setForm(saved);
      setNotice("Hero Beranda berhasil diperbarui dan langsung tampil di halaman utama.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan Hero Beranda.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AdminShell activeSection="hero">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-hairline)] pb-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              PENGATURAN VISUAL HALAMAN UTAMA (1 SLOT TUNGGAL)
            </p>
            <h1 className="font-display-section mt-1 text-[var(--color-ink)]">HERO BERANDA</h1>
          </div>
          <Link href="/" target="_blank" rel="noopener noreferrer">
            <Button type="button" variant="outline" size="compact">
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>LIHAT BERANDA</span>
            </Button>
          </Link>
        </div>

        {notice ? (
          <div
            role="status"
            className="border border-[var(--color-success-fg)]/30 bg-[var(--color-success-bg)] px-4 py-3 text-xs font-medium text-[var(--color-success-fg)]"
          >
            {notice}
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--color-danger-fg)]"
          >
            {error}
          </div>
        ) : null}

        {isLoading ? (
          <div className="h-72 animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface)]" />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Form Edit Hero Tunggal */}
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="flex flex-col gap-4 border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5 lg:col-span-5"
            >
              <Input
                label="Teks Kecil Atas"
                value={form.eyebrow}
                onChange={(e) => setForm((p) => ({ ...p, eyebrow: e.target.value }))}
                placeholder="PUMVE STUDIO INDONESIA"
              />

              <Input
                label="Judul Utama Hero"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Koleksi Terbaru"
              />

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="hero-subtitle-input"
                  className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
                >
                  Deskripsi Singkat
                </label>
                <textarea
                  id="hero-subtitle-input"
                  rows={3}
                  value={form.subtitle}
                  onChange={(e) => setForm((p) => ({ ...p, subtitle: e.target.value }))}
                  placeholder="Rilis resmi langsung dari studio PUMVE..."
                  className="w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
                />
              </div>

              <ImageUploadField
                label="Foto Hero Beranda (Unggah / URL)"
                value={form.imageUrl}
                onChange={(url) => setForm((p) => ({ ...p, imageUrl: url }))}
              />

              <div className="border-t border-[var(--color-hairline)] pt-3">
                <Button type="submit" variant="primary" fullWidth isLoading={isSaving}>
                  SIMPAN HERO BERANDA
                </Button>
              </div>
            </form>

            {/* Live Preview Hero Halaman Utama */}
            <div className="flex flex-col gap-3 lg:col-span-7">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                PRATINJAU LANGSUNG HALAMAN UTAMA
              </p>
              <div className="grid grid-cols-1 border border-[var(--color-border-strong)] bg-[#0A0A0A] text-[#F4F2ED] sm:grid-cols-12">
                <div className="flex flex-col justify-between gap-6 p-6 sm:col-span-7">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-[0.08em] text-[#D4D4D4]">
                      {form.eyebrow || "PUMVE STUDIO INDONESIA"}
                    </p>
                    <h2 className="font-display-section mt-3 text-[#F4F2ED]">
                      {form.title || "Koleksi Terbaru"}
                    </h2>
                    <p className="mt-3 text-xs leading-relaxed text-[#D4D4D4]">
                      {form.subtitle ||
                        "Rilis resmi langsung dari studio PUMVE. Siluet monokrom heavyweight dengan konstruksi garmen presisi."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="compact"
                      className="bg-[var(--color-surface)] text-[var(--color-ink)]"
                    >
                      <span>JELAJAHI KOLEKSI</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                    <Button type="button" variant="inverseOutline" size="compact">
                      FIRST DROP
                    </Button>
                  </div>
                </div>

                <div className="relative min-h-[260px] border-t border-[#262626] sm:col-span-5 sm:border-l sm:border-t-0">
                  <Image
                    src={form.imageUrl || "/images/editorial/p1_w001.png"}
                    alt={form.title || "Pratinjau Hero PUMVE"}
                    fill
                    sizes="(max-width: 768px) 100vw, 35vw"
                    className="object-cover"
                  />
                </div>
              </div>
              <p className="text-xs text-[var(--color-ink-muted)]">
                Tombol &ldquo;JELAJAHI KOLEKSI&rdquo; dan tombol dinamis First-Drop / Lookbook di
                sampingnya tetap dikelola otomatis oleh sistem.
              </p>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
