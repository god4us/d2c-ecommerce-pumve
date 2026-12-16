import { httpRequest } from "@/lib/httpClient";
import { delayMock } from "@/mocks/mockStore";
import { ApiError } from "@/types/api";
import type { LookbookPost } from "@/types/lookbook";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

const FALLBACK_POSTS: LookbookPost[] = [
  {
    id: "lb-1",
    title: "Membedah Kain Heavyweight Cotton 280 GSM PUMVE",
    slug: "membedah-kain-heavyweight-cotton-280-gsm-pumve",
    tag: "MATERIAL",
    coverImageUrl: "/images/editorial/p1_ov01.png",
    excerpt:
      "Mengapa gramasi 280 GSM hingga French Terry 420 GSM dipilih untuk mempertahankan struktur siluet monokrom sepanjang hari.",
    content:
      "Setiap rilisan PUMVE berangkat dari pengujian rajutan cotton combed studio.\n\nSeluruh investasi material dihadirkan langsung kepada pelanggan.",
    isPublished: true,
    publishedAt: new Date(Date.now() - 48 * 3600_000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export interface LookbookQueryOptions {
  tag?: string;
  q?: string;
  limit?: number;
}

export const lookbookService = {
  async listPosts(tagOrOpts?: string | LookbookQueryOptions, limitArg?: number): Promise<LookbookPost[]> {
    const opts: LookbookQueryOptions =
      typeof tagOrOpts === "string" || tagOrOpts === undefined
        ? { tag: tagOrOpts, limit: limitArg }
        : tagOrOpts;

    const tag = opts.tag;
    const q = opts.q?.trim();
    const limit = opts.limit ?? limitArg;

    if (!USE_MOCK) {
      const params = new URLSearchParams();
      if (tag && tag !== "ALL" && tag !== "SEMUA") params.set("tag", tag);
      if (q) params.set("q", q);
      if (limit && limit > 0) params.set("limit", String(limit));
      const qs = params.toString();
      const res = await httpRequest<LookbookPost[]>(`/lookbook${qs ? `?${qs}` : ""}`, {
        method: "GET",
        skipAuth: true,
      });
      return res.data;
    }

    await delayMock(80);
    let list = FALLBACK_POSTS;
    if (tag && tag !== "ALL" && tag !== "SEMUA") {
      list = list.filter((p) => p.tag.toUpperCase() === tag.toUpperCase());
    }
    if (q) {
      const ql = q.toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(ql) ||
          p.excerpt.toLowerCase().includes(ql) ||
          p.content.toLowerCase().includes(ql)
      );
    }
    return limit ? list.slice(0, limit) : list;
  },

  async getPostBySlug(slug: string): Promise<LookbookPost> {
    if (!USE_MOCK) {
      const res = await httpRequest<LookbookPost>(`/lookbook/${encodeURIComponent(slug)}`, {
        method: "GET",
        skipAuth: true,
      });
      return res.data;
    }

    await delayMock(60);
    const found = FALLBACK_POSTS.find((p) => p.slug === slug);
    if (!found) {
      throw new ApiError({ status: 404, message: "Artikel lookbook tidak ditemukan." });
    }
    return found;
  },
};
