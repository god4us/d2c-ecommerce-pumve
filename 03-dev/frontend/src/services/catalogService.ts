import { httpRequest } from "@/lib/httpClient";
import { delayMock, getMockDb } from "@/mocks/mockStore";
import { SEED_CATEGORIES } from "@/mocks/seed";
import { ApiError, type PaginationMeta } from "@/types/api";
import type { Category, HomePayload, Product, ProductFilterQuery } from "@/types/catalog";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

export interface ProductListResult {
  items: Product[];
  meta: PaginationMeta;
}

export const catalogService = {
  async getCategories(): Promise<Category[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<Category[]>("/categories", { method: "GET", skipAuth: true });
      return res.data;
    }
    await delayMock(60);
    return SEED_CATEGORIES;
  },

  async getHome(): Promise<HomePayload> {
    if (!USE_MOCK) {
      const res = await httpRequest<HomePayload>("/home", { method: "GET", skipAuth: true });
      return res.data;
    }

    await delayMock(120);
    const db = getMockDb();
    const activeDrop = db.drops.find((d) => d.isActive) ?? null;

    return {
      banners: db.banners.filter((b) => b.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
      activeDropSummary: activeDrop
        ? {
            id: activeDrop.id,
            slug: activeDrop.slug,
            title: activeDrop.title,
            launchAt: activeDrop.launchAt,
            endsAt: activeDrop.endsAt,
            discountPercent: activeDrop.discountPercent,
            maxQuota: activeDrop.maxQuota,
            remainingQuota: activeDrop.remainingQuota,
            serverTime: new Date().toISOString(),
            status: activeDrop.status,
          }
        : null,
      featuredProducts: db.products.filter((p) => p.isActive).slice(0, 4),
    };
  },

  async getProducts(query: ProductFilterQuery = {}): Promise<ProductListResult> {
    if (!USE_MOCK) {
      const params = new URLSearchParams();
      if (query.q) params.set("q", query.q);
      if (query.category && query.category !== "ALL") params.set("category", query.category);
      if (query.gender && query.gender !== "ALL") params.set("gender", query.gender);
      if (query.cutting && query.cutting !== "ALL") params.set("cutting", query.cutting);
      if (query.size && query.size !== "ALL") params.set("size", query.size);
      if (query.sort) params.set("sort", query.sort);
      if (query.page) params.set("page", String(query.page));
      if (query.limit) params.set("limit", String(query.limit));

      const qs = params.toString();
      const res = await httpRequest<Product[]>(`/products${qs ? `?${qs}` : ""}`, {
        method: "GET",
        skipAuth: true,
      });
      return {
        items: res.data,
        meta: res.meta ?? {
          page: query.page ?? 1,
          limit: query.limit ?? 12,
          totalItems: res.data.length,
          totalPages: 1,
        },
      };
    }

    await delayMock(120);
    const db = getMockDb();
    let list = db.products.filter((p) => p.isActive);

    if (query.q && query.q.trim()) {
      const q = query.q.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.cuttingType || "").toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.gender.toLowerCase().includes(q)
      );
    }

    if (query.category && query.category !== "ALL") {
      const cat = query.category.toLowerCase();
      list = list.filter((p) => p.categorySlug.toLowerCase() === cat || p.categoryId === query.category);
    }

    if (query.gender && query.gender !== "ALL") {
      list = list.filter((p) => p.gender === query.gender);
    }

    if (query.cutting && query.cutting !== "ALL") {
      list = list.filter((p) => p.cuttingType === query.cutting);
    }

    if (query.size && query.size !== "ALL") {
      list = list.filter((p) =>
        p.variants.some((v) => v.size === query.size && v.stockQty > 0)
      );
    }

    const sort = query.sort || "newest";
    if (sort === "price_asc") {
      list = [...list].sort((a, b) => a.basePrice - b.basePrice);
    } else if (sort === "price_desc") {
      list = [...list].sort((a, b) => b.basePrice - a.basePrice);
    } else {
      list = [...list].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, query.limit ?? 12);
    const totalItems = list.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const start = (page - 1) * limit;

    return {
      items: list.slice(start, start + limit),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  },

  async getProductBySlug(slug: string): Promise<Product> {
    let normalizedSlug = slug.trim();
    try {
      normalizedSlug = decodeURIComponent(normalizedSlug);
    } catch {
      // keep raw slug if malformed percent encoding
    }

    if (!USE_MOCK) {
      const res = await httpRequest<Product>(`/products/${encodeURIComponent(normalizedSlug)}`, {
        method: "GET",
        skipAuth: true,
      });
      return res.data;
    }

    await delayMock(100);
    const db = getMockDb();
    const product = db.products.find(
      (p) => p.slug.toLowerCase() === normalizedSlug.toLowerCase() && p.isActive
    );
    if (!product) {
      throw new ApiError({
        status: 404,
        message: "Produk tidak ditemukan atau sudah diarsipkan.",
        errorCode: "PRODUCT_NOT_FOUND",
      });
    }
    return product;
  },
};
