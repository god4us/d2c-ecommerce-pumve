import { httpRequest, httpUpload } from "@/lib/httpClient";
import { tokenStorage } from "@/lib/storage";
import {
  delayMock,
  findCurrentMockUser,
  getMockDb,
  recomputeProductSoldOut,
  saveMockDb,
} from "@/mocks/mockStore";
import { SEED_BITESHIP_AREAS, SEED_CATEGORIES } from "@/mocks/seed";
import { ApiError } from "@/types/api";
import type {
  AdminDashboardMetrics,
  AdminDropInput,
  AdminProductInput,
  AdminSizeChartInput,
  AdminUpdateOrderStatusInput,
  AdminUserSummary,
  HeroBannerConfig,
  ShippingSettings,
  UpdateShippingSettingsInput,
} from "@/types/admin";
import type { BiteshipArea } from "@/types/address";
import type { Category, EditorialBanner, Product, SizeChartTemplate } from "@/types/catalog";
import type { DropCampaign } from "@/types/drop";
import type { AdminLookbookPostInput, LookbookPost } from "@/types/lookbook";
import type { Order } from "@/types/order";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

function assertMockAdmin(): void {
  const user = findCurrentMockUser(tokenStorage.get());
  if (!user) {
    throw new ApiError({ status: 401, message: "Harap masuk dengan akun Admin." });
  }
  if (user.role !== "ADMIN") {
    throw new ApiError({
      status: 403,
      message: "Akses ditolak. Halaman ini khusus Admin PUMVE.",
      errorCode: "FORBIDDEN_ADMIN_ONLY",
    });
  }
}

export const adminService = {
  async getMetrics(): Promise<AdminDashboardMetrics> {
    if (!USE_MOCK) {
      const res = await httpRequest<AdminDashboardMetrics>("/admin/metrics", { method: "GET" });
      return res.data;
    }

    await delayMock(80);
    assertMockAdmin();
    const db = getMockDb();
    const allVariants = db.products.flatMap((p) => p.variants);
    const activeDrop = db.drops[0];
    return {
      totalActiveSkus: allVariants.length,
      lowStockSkus: allVariants.filter((v) => v.stockQty < 5).length,
      ordersToShip: db.orders.filter((o) => o.status === "PAID" || o.status === "PACKED").length,
      paidOrdersToShip: db.orders.filter((o) => o.status === "PAID").length,
      dropQuotaClaimed: activeDrop ? activeDrop.maxQuota - activeDrop.remainingQuota : 0,
      dropQuotaTotal: activeDrop ? activeDrop.maxQuota : 0,
    };
  },

  async listProducts(): Promise<Product[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<Product[]>("/admin/products", { method: "GET" });
      return res.data;
    }
    await delayMock(90);
    assertMockAdmin();
    return getMockDb().products;
  },

  async createProduct(input: AdminProductInput): Promise<Product> {
    if (!USE_MOCK) {
      const res = await httpRequest<Product>("/admin/products", { method: "POST", body: input });
      return res.data;
    }

    await delayMock(120);
    assertMockAdmin();
    if (!input.name.trim() || input.basePrice <= 0 || input.weightGram <= 0) {
      throw new ApiError({
        status: 422,
        message: "Nama produk, harga > 0, dan berat gram wajib valid.",
      });
    }

    const db = getMockDb();
    const id = `prod-${Date.now()}`;
    const cat = SEED_CATEGORIES.find((c) => c.id === input.categoryId) || SEED_CATEGORIES[0];
    const product = recomputeProductSoldOut({
      id,
      categoryId: cat.id,
      categoryName: cat.name,
      categorySlug: cat.slug,
      name: input.name.trim(),
      slug: input.slug.trim() || `pumve-${Date.now()}`,
      description: input.description,
      gender: input.gender,
      cuttingType: input.cuttingType,
      materialInfo: input.materialInfo,
      sizeChart: input.sizeChart ?? db.products[0].sizeChart,
      basePrice: input.basePrice,
      weightGram: input.weightGram,
      isActive: input.isActive ?? true,
      isSoldOut: false,
      isFirstDropEligible: input.isFirstDropEligible ?? false,
      images: [
        {
          id: `img-${id}`,
          imageUrl: input.imageUrl || "/images/editorial/p1_w001.png",
          altText: input.name,
          isPrimary: true,
          sortOrder: 1,
        },
      ],
      variants: input.variants.map((v, idx) => ({
        id: v.id || `var-${id}-${idx}`,
        productId: id,
        skuCode: v.skuCode,
        size: v.size,
        colorName: v.colorName,
        priceOverride: v.priceOverride,
        stockQty: Math.max(0, v.stockQty),
      })),
      createdAt: new Date().toISOString(),
    });

    db.products.unshift(product);
    saveMockDb(db);
    return product;
  },

  async updateProduct(id: string, input: Partial<AdminProductInput>): Promise<Product> {
    if (!USE_MOCK) {
      const res = await httpRequest<Product>(`/admin/products/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: input,
      });
      return res.data;
    }

    await delayMock(120);
    assertMockAdmin();
    const db = getMockDb();
    const idx = db.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new ApiError({ status: 404, message: "Produk tidak ditemukan." });

    const existing = db.products[idx];
    const updated = recomputeProductSoldOut({
      ...existing,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.gender !== undefined ? { gender: input.gender } : {}),
      ...(input.cuttingType !== undefined ? { cuttingType: input.cuttingType } : {}),
      ...(input.basePrice !== undefined ? { basePrice: input.basePrice } : {}),
      ...(input.weightGram !== undefined ? { weightGram: input.weightGram } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.isFirstDropEligible !== undefined
        ? { isFirstDropEligible: input.isFirstDropEligible }
        : {}),
      ...(input.variants !== undefined
        ? {
            variants: input.variants.map((v, vi) => ({
              id: v.id || `var-${id}-${vi}`,
              productId: id,
              skuCode: v.skuCode,
              size: v.size,
              colorName: v.colorName,
              priceOverride: v.priceOverride,
              stockQty: Math.max(0, v.stockQty),
            })),
          }
        : {}),
    });

    db.products[idx] = updated;
    saveMockDb(db);
    return updated;
  },

  async deleteProduct(
    id: string
  ): Promise<{ archived: boolean; deleted: boolean; message: string }> {
    if (!USE_MOCK) {
      const res = await httpRequest<{ archived: boolean; deleted: boolean }>(
        `/admin/products/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      return {
        archived: Boolean(res.data?.archived),
        deleted: Boolean(res.data?.deleted),
        message: res.message || "Produk diproses.",
      };
    }
    await delayMock(90);
    assertMockAdmin();
    const db = getMockDb();
    db.products = db.products.filter((p) => p.id !== id);
    saveMockDb(db);
    return { archived: false, deleted: true, message: "Produk berhasil dihapus." };
  },

  async listSizeCharts(): Promise<SizeChartTemplate[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<SizeChartTemplate[]>("/admin/size-charts", { method: "GET" });
      return res.data;
    }
    await delayMock(60);
    assertMockAdmin();
    return [];
  },

  async createSizeChart(input: AdminSizeChartInput): Promise<SizeChartTemplate> {
    if (!USE_MOCK) {
      const res = await httpRequest<SizeChartTemplate>("/admin/size-charts", {
        method: "POST",
        body: input,
      });
      return res.data;
    }
    throw new ApiError({ status: 501, message: "Template size chart hanya di mode full-stack." });
  },

  async updateSizeChart(
    id: string,
    input: Partial<AdminSizeChartInput>
  ): Promise<SizeChartTemplate> {
    if (!USE_MOCK) {
      const res = await httpRequest<SizeChartTemplate>(
        `/admin/size-charts/${encodeURIComponent(id)}`,
        { method: "PATCH", body: input }
      );
      return res.data;
    }
    throw new ApiError({ status: 501, message: "Template size chart hanya di mode full-stack." });
  },

  async deleteSizeChart(id: string): Promise<void> {
    if (!USE_MOCK) {
      await httpRequest<null>(`/admin/size-charts/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      return;
    }
    throw new ApiError({ status: 501, message: "Template size chart hanya di mode full-stack." });
  },

  async listDrops(): Promise<DropCampaign[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<DropCampaign[]>("/admin/drops", { method: "GET" });
      return res.data;
    }
    await delayMock(80);
    assertMockAdmin();
    return getMockDb().drops;
  },

  async createDrop(input: AdminDropInput): Promise<DropCampaign> {
    if (!USE_MOCK) {
      const res = await httpRequest<DropCampaign>("/admin/drops", { method: "POST", body: input });
      return res.data;
    }
    await delayMock(120);
    assertMockAdmin();
    const db = getMockDb();
    const drop: DropCampaign = {
      id: `drop-${Date.now()}`,
      ...input,
      remainingQuota: input.maxQuota,
      status: input.isActive ? "LIVE" : "UPCOMING",
    };
    db.drops.unshift(drop);
    saveMockDb(db);
    return drop;
  },

  async updateDrop(id: string, input: Partial<AdminDropInput>): Promise<DropCampaign> {
    if (!USE_MOCK) {
      const res = await httpRequest<DropCampaign>(`/admin/drops/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: input,
      });
      return res.data;
    }
    await delayMock(100);
    assertMockAdmin();
    const db = getMockDb();
    const idx = db.drops.findIndex((d) => d.id === id);
    if (idx === -1) throw new ApiError({ status: 404, message: "Campaign tidak ditemukan." });
    db.drops[idx] = { ...db.drops[idx], ...input };
    saveMockDb(db);
    return db.drops[idx];
  },

  async listBanners(): Promise<EditorialBanner[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<EditorialBanner[]>("/admin/banners", { method: "GET" });
      return res.data;
    }
    await delayMock(80);
    assertMockAdmin();
    return getMockDb().banners;
  },

  async upsertBanner(banner: EditorialBanner): Promise<EditorialBanner> {
    if (!USE_MOCK) {
      const res = await httpRequest<EditorialBanner>("/admin/banners", {
        method: "POST",
        body: banner,
      });
      return res.data;
    }
    await delayMock(100);
    assertMockAdmin();
    const db = getMockDb();
    const idx = db.banners.findIndex((b) => b.id === banner.id);
    if (idx >= 0) db.banners[idx] = banner;
    else db.banners.push(banner);
    saveMockDb(db);
    return banner;
  },

  async listOrders(): Promise<Order[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<Order[]>("/admin/orders", { method: "GET" });
      return res.data;
    }
    await delayMock(90);
    assertMockAdmin();
    return getMockDb().orders;
  },

  async updateOrderStatus(orderCode: string, input: AdminUpdateOrderStatusInput): Promise<Order> {
    if (!USE_MOCK) {
      const res = await httpRequest<Order>(
        `/admin/orders/${encodeURIComponent(orderCode)}/status`,
        { method: "PATCH", body: input }
      );
      return res.data;
    }

    await delayMock(120);
    assertMockAdmin();

    if (input.status === "SHIPPED" && (!input.trackingNumber || !input.trackingNumber.trim())) {
      throw new ApiError({
        status: 422,
        message: "Nomor resi wajib diisi sebelum mengubah status menjadi SHIPPED.",
        errorCode: "TRACKING_NUMBER_REQUIRED",
        errors: {
          trackingNumber: "Nomor resi wajib diisi sebelum mengubah status ke SHIPPED.",
        },
      });
    }

    const db = getMockDb();
    const idx = db.orders.findIndex((o) => o.orderCode === orderCode);
    if (idx === -1) throw new ApiError({ status: 404, message: "Pesanan tidak ditemukan." });

    db.orders[idx] = {
      ...db.orders[idx],
      status: input.status,
      trackingNumber: input.trackingNumber?.trim() || db.orders[idx].trackingNumber,
      courierCompany: input.courierCompany || db.orders[idx].courierCompany,
    };
    saveMockDb(db);
    return db.orders[idx];
  },

  async uploadImage(file: File): Promise<{ url: string; filename: string }> {
    if (!USE_MOCK) {
      const fd = new FormData();
      fd.append("file", file);
      const res = await httpUpload<{ url: string; filename: string }>("/admin/upload", fd);
      return res.data;
    }
    throw new ApiError({ status: 501, message: "Upload file hanya tersedia di mode full-stack." });
  },

  async listCategories(): Promise<Category[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<Category[]>("/admin/categories", { method: "GET" });
      return res.data;
    }
    await delayMock(60);
    assertMockAdmin();
    return SEED_CATEGORIES;
  },

  async createCategory(input: { name: string; slug?: string; sortOrder?: number }): Promise<Category> {
    if (!USE_MOCK) {
      const res = await httpRequest<Category>("/admin/categories", { method: "POST", body: input });
      return res.data;
    }
    throw new ApiError({ status: 501, message: "Kategori dinamis hanya di mode full-stack." });
  },

  async updateCategory(
    id: string,
    input: { name?: string; slug?: string; sortOrder?: number }
  ): Promise<Category> {
    if (!USE_MOCK) {
      const res = await httpRequest<Category>(`/admin/categories/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: input,
      });
      return res.data;
    }
    throw new ApiError({ status: 501, message: "Kategori dinamis hanya di mode full-stack." });
  },

  async deleteCategory(id: string): Promise<void> {
    if (!USE_MOCK) {
      await httpRequest<null>(`/admin/categories/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      return;
    }
    throw new ApiError({ status: 501, message: "Kategori dinamis hanya di mode full-stack." });
  },

  async deleteBanner(id: string): Promise<void> {
    if (!USE_MOCK) {
      await httpRequest<null>(`/admin/banners/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      return;
    }
    await delayMock(60);
    assertMockAdmin();
    const db = getMockDb();
    db.banners = db.banners.filter((b) => b.id !== id);
    saveMockDb(db);
  },

  async getHero(): Promise<HeroBannerConfig> {
    if (!USE_MOCK) {
      const res = await httpRequest<HeroBannerConfig>("/admin/hero", { method: "GET" });
      return res.data;
    }
    await delayMock(60);
    assertMockAdmin();
    const hero = getMockDb().banners.find((b) => b.bannerType === "HERO");
    return {
      eyebrow: hero?.ctaLabel || "PUMVE STUDIO INDONESIA",
      title: hero?.title || "Koleksi Terbaru",
      subtitle:
        hero?.subtitle ||
        "Rilis resmi langsung dari studio PUMVE. Siluet monokrom heavyweight dengan konstruksi garmen presisi.",
      imageUrl: hero?.imageDesktopUrl || "/images/editorial/p1_w001.png",
    };
  },

  async updateHero(input: HeroBannerConfig): Promise<HeroBannerConfig> {
    if (!USE_MOCK) {
      const res = await httpRequest<HeroBannerConfig>("/admin/hero", {
        method: "PUT",
        body: input,
      });
      return res.data;
    }
    await delayMock(90);
    assertMockAdmin();
    return input;
  },

  async deleteDrop(id: string): Promise<void> {
    if (!USE_MOCK) {
      await httpRequest<null>(`/admin/drops/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      return;
    }
    await delayMock(60);
    assertMockAdmin();
    const db = getMockDb();
    db.drops = db.drops.filter((d) => d.id !== id);
    saveMockDb(db);
  },

  async listLookbookPosts(): Promise<LookbookPost[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<LookbookPost[]>("/admin/lookbook", { method: "GET" });
      return res.data;
    }
    await delayMock(60);
    assertMockAdmin();
    return [];
  },

  async createLookbookPost(input: AdminLookbookPostInput): Promise<LookbookPost> {
    if (!USE_MOCK) {
      const res = await httpRequest<LookbookPost>("/admin/lookbook", {
        method: "POST",
        body: input,
      });
      return res.data;
    }
    throw new ApiError({ status: 501, message: "Lookbook admin hanya tersedia di mode full-stack." });
  },

  async updateLookbookPost(
    id: string,
    input: Partial<AdminLookbookPostInput>
  ): Promise<LookbookPost> {
    if (!USE_MOCK) {
      const res = await httpRequest<LookbookPost>(`/admin/lookbook/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: input,
      });
      return res.data;
    }
    throw new ApiError({ status: 501, message: "Lookbook admin hanya tersedia di mode full-stack." });
  },

  async deleteLookbookPost(id: string): Promise<void> {
    if (!USE_MOCK) {
      await httpRequest<null>(`/admin/lookbook/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      return;
    }
    throw new ApiError({ status: 501, message: "Lookbook admin hanya tersedia di mode full-stack." });
  },

  async listUsers(query?: { q?: string; role?: string }): Promise<AdminUserSummary[]> {
    if (!USE_MOCK) {
      const params = new URLSearchParams();
      if (query?.q) params.set("q", query.q);
      if (query?.role && query.role !== "ALL") params.set("role", query.role);
      const qs = params.toString();
      const res = await httpRequest<AdminUserSummary[]>(`/admin/users${qs ? `?${qs}` : ""}`, {
        method: "GET",
      });
      return res.data;
    }
    await delayMock(60);
    assertMockAdmin();
    return getMockDb().accounts.map((acc) => ({
      id: acc.user.id,
      fullName: acc.user.fullName,
      email: acc.user.email,
      phone: acc.user.phone,
      role: acc.user.role,
      createdAt: acc.user.createdAt,
      orderCount: 0,
      totalSpent: 0,
      hasGoogleAuth: false,
    }));
  },

  async getShippingSettings(): Promise<ShippingSettings> {
    if (!USE_MOCK) {
      const res = await httpRequest<ShippingSettings>("/admin/settings/shipping", {
        method: "GET",
      });
      return res.data;
    }
    await delayMock(60);
    assertMockAdmin();
    return {
      originLabel: "Kebayoran Baru, Jakarta Selatan",
      originAreaId: "IDNP6JKT12110",
      originPostalCode: "12110",
    };
  },

  async updateShippingSettings(input: UpdateShippingSettingsInput): Promise<ShippingSettings> {
    if (!USE_MOCK) {
      const res = await httpRequest<ShippingSettings>("/admin/settings/shipping", {
        method: "PATCH",
        body: input,
      });
      return res.data;
    }
    await delayMock(80);
    assertMockAdmin();
    return input;
  },

  async searchAdminShippingAreas(query: string): Promise<BiteshipArea[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<BiteshipArea[]>(
        `/admin/settings/shipping/areas?q=${encodeURIComponent(query)}`,
        { method: "GET" }
      );
      return res.data;
    }
    await delayMock(60);
    assertMockAdmin();
    const ql = query.trim().toLowerCase();
    if (!ql) return SEED_BITESHIP_AREAS;
    return SEED_BITESHIP_AREAS.filter(
      (a) =>
        a.name.toLowerCase().includes(ql) ||
        a.cityName.toLowerCase().includes(ql) ||
        a.districtName.toLowerCase().includes(ql) ||
        a.postalCode.includes(ql)
    );
  },
};
