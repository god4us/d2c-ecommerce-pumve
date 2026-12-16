"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, RefreshCw, Search, X } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { Button } from "@/components/ui/Button";
import { formatDateWIB } from "@/lib/format";
import { lookbookService } from "@/services/lookbookService";
import type { LookbookPost } from "@/types/lookbook";

export default function LookbookPage() {
  const [posts, setPosts] = useState<LookbookPost[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadPosts = useCallback(async (q: string) => {
    setIsLoading(true);
    setError("");
    try {
      const list = await lookbookService.listPosts({ q: q || undefined });
      setPosts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat lookbook.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setActiveQuery(searchInput.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadPosts(activeQuery);
    }, 0);
    return () => clearTimeout(t);
  }, [activeQuery, loadPosts]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const handleReset = () => {
    setSearchInput("");
    setActiveQuery("");
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/lookbook" />

      <main className="flex-1">
        {/* Simple Editorial Header */}
        <section className="border-b border-[var(--color-hairline)] bg-[var(--color-nav-bg)] px-4 py-10 text-[var(--color-inverse)] md:px-6 md:py-12">
          <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-2">
            <h1 className="font-display-hero text-[var(--color-inverse)]">LOOKBOOK</h1>
            <p className="text-sm text-[#D4D4D4] md:text-base">
              Cerita koleksi, bahan, dan arsip rilisan PUMVE.
            </p>
          </div>
        </section>

        {/* Clean Search Box Bar */}
        <section className="border-b border-[var(--color-hairline)] bg-[var(--color-surface)]">
          <div className="mx-auto w-full max-w-[1280px] px-4 py-4 md:px-6">
            <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-0 flex-1 max-w-md">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-ink-muted)]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Cari artikel lookbook..."
                  aria-label="Cari artikel lookbook"
                  className="h-10 w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] pl-9 pr-3 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:border-[var(--color-border-strong)] focus:outline-none"
                />
              </div>

              {searchInput.trim() !== "" || activeQuery !== "" ? (
                <Button type="button" variant="outline" size="compact" onClick={handleReset}>
                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>RESET</span>
                </Button>
              ) : null}
            </form>
          </div>
        </section>

        {/* Editorial Articles Grid */}
        <section className="mx-auto w-full max-w-[1280px] px-4 py-10 md:px-6 md:py-14">
          {error ? (
            <div className="border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-6 text-sm text-[var(--color-danger-fg)]">
              <p>{error}</p>
              <Button
                variant="outline"
                size="compact"
                onClick={() => void loadPosts(activeQuery)}
                className="mt-3"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                COBA LAGI
              </Button>
            </div>
          ) : isLoading ? (
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[4/5] animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]"
                />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                {activeQuery
                  ? `Tidak ada artikel lookbook yang cocok dengan "${activeQuery}".`
                  : "Belum ada artikel lookbook yang dipublikasikan."}
              </p>
              {activeQuery ? (
                <Button
                  type="button"
                  variant="outline"
                  size="compact"
                  onClick={handleReset}
                  className="mt-4"
                >
                  TAMPILKAN SEMUA ARTIKEL
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
              {posts.map((post) => (
                <article
                  key={post.id}
                  className="flex flex-col justify-between border border-[var(--color-hairline)] bg-[var(--color-surface)] transition-colors hover:border-[var(--color-border-strong)]"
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
                        className="object-cover transition-transform duration-300 hover:scale-[1.02]"
                      />
                      <span className="absolute left-3 top-3 rounded-[2px] bg-[var(--color-ink)] px-2.5 py-1 font-mono text-xs font-semibold uppercase text-[var(--color-inverse)]">
                        {post.tag}
                      </span>
                    </Link>

                    <div className="p-5">
                      <p className="font-mono text-xs text-[var(--color-ink-muted)]">
                        {formatDateWIB(post.publishedAt)}
                      </p>
                      <h2 className="font-display-section mt-2 text-lg leading-snug text-[var(--color-ink)]">
                        <Link
                          href={`/lookbook/${encodeURIComponent(post.slug)}`}
                          className="hover:underline"
                        >
                          {post.title}
                        </Link>
                      </h2>
                      <p className="mt-2.5 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
                        {post.excerpt}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-[var(--color-hairline)] px-5 py-3.5">
                    <Link
                      href={`/lookbook/${encodeURIComponent(post.slug)}`}
                      className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] hover:underline"
                    >
                      <span>BACA ARTIKEL</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}

          <div className="mt-12 flex flex-wrap items-center justify-center gap-4 border-t border-[var(--color-hairline)] pt-8">
            <Link href="/catalog">
              <Button variant="primary">JELAJAHI SELURUH KATALOG</Button>
            </Link>
            <Link href="/drops">
              <Button variant="outline">LIHAT FIRST DROP</Button>
            </Link>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
