"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { Edit3, ExternalLink, Plus, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useAuth } from "@/contexts/AuthContext";
import { formatDateWIB } from "@/lib/format";
import { adminService } from "@/services/adminService";
import type { AdminLookbookPostInput, LookbookPost } from "@/types/lookbook";

export default function AdminLookbookPage() {
  const { isAdmin } = useAuth();

  const [posts, setPosts] = useState<LookbookPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<AdminLookbookPostInput>({
    title: "",
    slug: "",
    tag: "EDITORIAL",
    coverImageUrl: "/images/editorial/p1_ov01.png",
    excerpt: "",
    content: "",
    isPublished: true,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const loadPosts = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setError("");
    try {
      const list = await adminService.listLookbookPosts();
      setPosts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat artikel lookbook.");
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadPosts();
    }, 0);
    return () => clearTimeout(t);
  }, [loadPosts]);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      title: "",
      slug: "",
      tag: "VOL. 01",
      coverImageUrl: "/images/editorial/p1_ov01.png",
      excerpt: "",
      content: "",
      isPublished: true,
    });
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (post: LookbookPost) => {
    setEditingId(post.id);
    setForm({
      title: post.title,
      slug: post.slug,
      tag: post.tag,
      coverImageUrl: post.coverImageUrl,
      excerpt: post.excerpt,
      content: post.content,
      isPublished: post.isPublished,
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (
      form.title.trim().length < 3 ||
      !form.coverImageUrl.trim() ||
      !form.excerpt.trim() ||
      !form.content.trim()
    ) {
      setFormError("Judul, gambar sampul, ringkasan, dan isi artikel wajib diisi.");
      return;
    }

    setIsSaving(true);
    try {
      if (editingId) {
        await adminService.updateLookbookPost(editingId, form);
      } else {
        await adminService.createLookbookPost(form);
      }
      setModalOpen(false);
      await loadPosts();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal menyimpan artikel lookbook.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError("");
    try {
      await adminService.deleteLookbookPost(id);
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus artikel.");
    }
  };

  return (
    <AdminShell activeSection="lookbook">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-hairline)] pb-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              EDITORIAL BLOG &amp; JURNAL MATERIAL
            </p>
            <h1 className="font-display-section mt-1 text-[var(--color-ink)]">
              LOOKBOOK &amp; ARTIKEL BLOG
            </h1>
          </div>
          <Button type="button" variant="primary" onClick={openCreate}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            <span>TULIS ARTIKEL BARU</span>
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
          <div className="h-64 animate-pulse bg-[var(--color-surface)]" />
        ) : posts.length === 0 ? (
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Belum ada artikel lookbook terdaftar.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {posts.map((post) => (
              <article
                key={post.id}
                className="flex flex-col justify-between border border-[var(--color-hairline)] bg-[var(--color-surface)]"
              >
                <div>
                  <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
                    <Image
                      src={post.coverImageUrl}
                      alt={post.title}
                      fill
                      sizes="(max-width: 768px) 100vw, 50vw"
                      className="object-cover"
                    />
                    <div className="absolute left-3 top-3 flex gap-1.5">
                      <span className="rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-inverse)]">
                        {post.tag}
                      </span>
                      <span className="rounded-[2px] bg-[var(--color-surface)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-ink)]">
                        {post.isPublished ? "PUBLISHED" : "DRAFT"}
                      </span>
                    </div>
                  </div>
                  <div className="p-4">
                    <p className="font-mono text-xs text-[var(--color-ink-muted)]">
                      {formatDateWIB(post.publishedAt)}
                    </p>
                    <h2 className="mt-1.5 text-base font-bold text-[var(--color-ink)]">
                      {post.title}
                    </h2>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
                      {post.excerpt}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-hairline)] p-4">
                  <Link
                    href={`/lookbook/${encodeURIComponent(post.slug)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button type="button" variant="outline" size="compact">
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>PREVIEW</span>
                    </Button>
                  </Link>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="compact"
                      onClick={() => openEdit(post)}
                    >
                      <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>EDIT</span>
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="compact"
                      onClick={() => void handleDelete(post.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>HAPUS</span>
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "EDIT ARTIKEL LOOKBOOK" : "TULIS ARTIKEL LOOKBOOK BARU"}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-4">
          {formError ? (
            <div
              role="alert"
              className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-3 text-xs font-medium text-[var(--color-danger-fg)]"
            >
              {formError}
            </div>
          ) : null}

          <Input
            label="Judul Artikel"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="cth: Membedah Kain Heavyweight Cotton 280 GSM"
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Slug URL (Opsional)"
              value={form.slug || ""}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              placeholder="otomatis-dari-judul"
            />
            <Input
              label="Tag Editorial"
              value={form.tag}
              onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase() })}
              placeholder="VOL. 01 / MATERIAL / UPCOMING"
            />
          </div>

          <ImageUploadField
            label="Foto Sampul Artikel (Upload / URL)"
            value={form.coverImageUrl}
            onChange={(url) => setForm({ ...form, coverImageUrl: url })}
          />

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="lookbook-excerpt"
              className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
            >
              Ringkasan (Excerpt)
            </label>
            <textarea
              id="lookbook-excerpt"
              rows={2}
              value={form.excerpt}
              onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
              className="w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="lookbook-content"
              className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
            >
              Isi Artikel (Pisahkan paragraf dengan baris kosong)
            </label>
            <textarea
              id="lookbook-content"
              rows={6}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              className="w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={form.isPublished}
              onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
              className="h-4 w-4 accent-[var(--color-ink)]"
            />
            <span>Terbitkan Artikel di Storefront (/lookbook)</span>
          </label>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
              disabled={isSaving}
            >
              BATAL
            </Button>
            <Button type="submit" variant="primary" isLoading={isSaving}>
              SIMPAN ARTIKEL
            </Button>
          </div>
        </form>
      </Modal>
    </AdminShell>
  );
}
