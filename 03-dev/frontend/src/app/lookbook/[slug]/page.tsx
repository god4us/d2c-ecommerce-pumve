"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { Button } from "@/components/ui/Button";
import { formatDateWIB } from "@/lib/format";
import { lookbookService } from "@/services/lookbookService";
import type { LookbookPost } from "@/types/lookbook";

export default function LookbookDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params?.slug === "string" ? params.slug : "";

  const [post, setPost] = useState<LookbookPost | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    const t = setTimeout(() => {
      setIsLoading(true);
      setNotFound(false);
      void lookbookService
        .getPostBySlug(slug)
        .then((res) => {
          if (active) setPost(res);
        })
        .catch(() => {
          if (active) setNotFound(true);
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [slug]);

  const paragraphs = post ? post.content.split(/\n\s*\n/).filter((p) => p.trim()) : [];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/lookbook" />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 md:px-6 md:py-12">
        <div className="mb-6">
          <Link
            href="/lookbook"
            className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>KEMBALI KE LOOKBOOK</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="h-8 w-3/4 animate-pulse bg-[var(--color-surface-muted)]" />
            <div className="aspect-[16/10] animate-pulse bg-[var(--color-surface-muted)]" />
          </div>
        ) : notFound || !post ? (
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
            <p className="font-mono text-xs uppercase text-[var(--color-danger-fg)]">ARTIKEL TIDAK TERSEDIA</p>
            <h1 className="font-display-section mt-2 text-[var(--color-ink)]">
              ARTIKEL TIDAK DITEMUKAN
            </h1>
            <Link href="/lookbook" className="mt-5 inline-block">
              <Button variant="primary">KEMBALI KE LOOKBOOK</Button>
            </Link>
          </div>
        ) : (
          <article className="border border-[var(--color-hairline)] bg-[var(--color-surface)]">
            <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
              <Image
                src={post.coverImageUrl}
                alt={post.title}
                fill
                priority
                sizes="(max-width: 768px) 100vw, 768px"
                className="object-cover"
              />
            </div>

            <div className="p-6 md:p-10">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-[2px] bg-[var(--color-ink)] px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--color-inverse)]">
                  {post.tag}
                </span>
                <span className="font-mono text-xs text-[var(--color-ink-muted)]">
                  {formatDateWIB(post.publishedAt)}
                </span>
              </div>

              <h1 className="font-display-hero mt-4 text-[var(--color-ink)]">{post.title}</h1>

              <p className="mt-4 border-l-2 border-[var(--color-border-strong)] pl-4 text-base font-medium leading-relaxed text-[var(--color-ink-secondary)]">
                {post.excerpt}
              </p>

              <div className="mt-8 space-y-5 text-sm leading-relaxed text-[var(--color-ink)] md:text-base">
                {paragraphs.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>

              <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--color-hairline)] pt-6">
                <Link href="/lookbook">
                  <Button variant="outline">← KEMBALI KE LOOKBOOK</Button>
                </Link>
                <Link href="/catalog">
                  <Button variant="primary">LIHAT KOLEKSI KATALOG</Button>
                </Link>
              </div>
            </div>
          </article>
        )}
      </main>

      <Footer />
    </div>
  );
}
