import { httpRequest } from "@/lib/httpClient";
import { guestCartStorage, tokenStorage } from "@/lib/storage";
import {
  delayMock,
  findCurrentMockUser,
  getMockDb,
  saveMockDb,
  type MockDatabaseState,
  type MockServerCartLine,
} from "@/mocks/mockStore";
import { ApiError } from "@/types/api";
import type { Cart, CartItem, CartSyncResponse, GuestCartItem } from "@/types/cart";
import { catalogService } from "./catalogService";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

async function buildGuestCartFromApi(): Promise<Cart> {
  const guestLines = guestCartStorage.get();
  if (guestLines.length === 0) {
    return {
      items: [],
      totalItems: 0,
      totalWeightGram: 0,
      subtotalAmount: 0,
      estimatedDropDiscount: 0,
      hasActiveDropPromo: false,
    };
  }

  const [prodRes, homeRes] = await Promise.all([
    catalogService.getProducts({ limit: 50 }),
    catalogService.getHome().catch(() => null),
  ]);

  const activeDrop =
    homeRes?.activeDropSummary &&
    homeRes.activeDropSummary.status === "LIVE" &&
    homeRes.activeDropSummary.remainingQuota > 0
      ? homeRes.activeDropSummary
      : null;

  const items: CartItem[] = [];
  for (const line of guestLines) {
    for (const product of prodRes.items) {
      const variant = product.variants.find((v) => v.id === line.productVariantId);
      if (!variant || variant.stockQty <= 0) continue;
      const qty = Math.min(Math.max(1, line.quantity), variant.stockQty);
      const unitPrice = variant.priceOverride ?? product.basePrice;
      items.push({
        id: `ci-${variant.id}`,
        productId: product.id,
        productVariantId: variant.id,
        productName: product.name,
        productSlug: product.slug,
        imageUrl: product.images[0]?.imageUrl || "/images/editorial/p1_w001.png",
        cuttingType: product.cuttingType,
        size: variant.size,
        colorName: variant.colorName,
        skuCode: variant.skuCode,
        unitPrice,
        weightGram: product.weightGram,
        quantity: qty,
        stockQty: variant.stockQty,
        isFirstDropEligible: product.isFirstDropEligible,
      });
    }
  }

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalWeightGram = items.reduce((sum, item) => sum + item.weightGram * item.quantity, 0);
  const subtotalAmount = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  let estimatedDropDiscount = 0;
  if (activeDrop) {
    const eligible = items.find((i) => i.isFirstDropEligible);
    if (eligible) {
      estimatedDropDiscount = Math.round((eligible.unitPrice * activeDrop.discountPercent) / 100);
    }
  }

  return {
    items,
    totalItems,
    totalWeightGram,
    subtotalAmount,
    estimatedDropDiscount,
    hasActiveDropPromo: estimatedDropDiscount > 0,
  };
}

function buildCartPayload(db: MockDatabaseState, lines: MockServerCartLine[]): Cart {
  const activeDrop = db.drops.find((d) => d.isActive && d.status === "LIVE");
  const hasQuota = Boolean(activeDrop && activeDrop.remainingQuota > 0 && !db.flags.simulateQuotaConflict);

  const items: CartItem[] = [];
  for (const line of lines) {
    for (const product of db.products) {
      const variant = product.variants.find((v) => v.id === line.productVariantId);
      if (!variant) continue;
      if (variant.stockQty <= 0) continue;

      const qty = Math.min(Math.max(1, line.quantity), variant.stockQty);
      const unitPrice = variant.priceOverride ?? product.basePrice;
      items.push({
        id: `ci-${variant.id}`,
        productId: product.id,
        productVariantId: variant.id,
        productName: product.name,
        productSlug: product.slug,
        imageUrl: product.images[0]?.imageUrl || "/images/editorial/p1_w001.png",
        cuttingType: product.cuttingType,
        size: variant.size,
        colorName: variant.colorName,
        skuCode: variant.skuCode,
        unitPrice,
        weightGram: product.weightGram,
        quantity: qty,
        stockQty: variant.stockQty,
        isFirstDropEligible: product.isFirstDropEligible,
      });
    }
  }

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalWeightGram = items.reduce((sum, item) => sum + item.weightGram * item.quantity, 0);
  const subtotalAmount = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  let estimatedDropDiscount = 0;
  if (hasQuota && activeDrop) {
    const eligibleItem = items.find((item) => item.isFirstDropEligible);
    if (eligibleItem) {
      // PRD: Diskon 50% maksimal 1 pcs / akun
      estimatedDropDiscount = Math.round(
        (eligibleItem.unitPrice * activeDrop.discountPercent) / 100
      );
    }
  }

  return {
    items,
    totalItems,
    totalWeightGram,
    subtotalAmount,
    estimatedDropDiscount,
    hasActiveDropPromo: estimatedDropDiscount > 0,
  };
}

function resolveUserLines(db: MockDatabaseState): { userId: string | null; lines: MockServerCartLine[] } {
  const user = findCurrentMockUser(tokenStorage.get());
  if (!user) {
    const guest = guestCartStorage.get();
    return {
      userId: null,
      lines: guest.map((g) => ({ productVariantId: g.productVariantId, quantity: g.quantity })),
    };
  }
  const serverLines = db.cartsByUserId[user.id] ?? [];
  return { userId: user.id, lines: serverLines };
}

function persistLines(db: MockDatabaseState, userId: string | null, lines: MockServerCartLine[]): void {
  if (!userId) {
    const mapped: GuestCartItem[] = lines.map((line) => {
      const prod = db.products.find((p) => p.variants.some((v) => v.id === line.productVariantId));
      return {
        productId: prod?.id || "",
        productVariantId: line.productVariantId,
        quantity: line.quantity,
      };
    });
    guestCartStorage.set(mapped);
    return;
  }
  db.cartsByUserId[userId] = lines;
  saveMockDb(db);
}

export const cartService = {
  async getCart(): Promise<Cart> {
    const token = tokenStorage.get();
    if (!USE_MOCK) {
      if (token) {
        const res = await httpRequest<Cart>("/cart", { method: "GET" });
        return res.data;
      }
      return buildGuestCartFromApi();
    }

    await delayMock(80);
    const db = getMockDb();
    const { lines } = resolveUserLines(db);
    return buildCartPayload(db, lines);
  },

  async addItem(productVariantId: string, quantity = 1): Promise<Cart> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new ApiError({
        status: 422,
        message: "Jumlah item minimal 1.",
        errorCode: "INVALID_QUANTITY",
      });
    }

    const token = tokenStorage.get();
    if (!USE_MOCK) {
      if (token) {
        const res = await httpRequest<Cart>("/cart/items", {
          method: "POST",
          body: { productVariantId, quantity },
        });
        return res.data;
      }

      const prodRes = await catalogService.getProducts({ limit: 50 });
      const product = prodRes.items.find((p) =>
        p.variants.some((v) => v.id === productVariantId)
      );
      const variant = product?.variants.find((v) => v.id === productVariantId);
      if (!product || !variant) {
        throw new ApiError({ status: 404, message: "Varian ukuran produk tidak ditemukan." });
      }
      if (variant.stockQty <= 0) {
        throw new ApiError({
          status: 409,
          message: "Stok varian ukuran ini sudah habis.",
          errorCode: "OUT_OF_STOCK",
        });
      }

      const guestLines = [...guestCartStorage.get()];
      const idx = guestLines.findIndex((g) => g.productVariantId === productVariantId);
      const nextQty = (idx >= 0 ? guestLines[idx].quantity : 0) + quantity;
      if (nextQty > variant.stockQty) {
        throw new ApiError({
          status: 409,
          message: `Stok tersisa untuk ukuran ${variant.size} hanya ${variant.stockQty} pcs.`,
          errorCode: "INSUFFICIENT_STOCK",
        });
      }
      if (idx >= 0) {
        guestLines[idx] = { ...guestLines[idx], quantity: nextQty };
      } else {
        guestLines.push({
          productId: product.id,
          productVariantId: variant.id,
          quantity: nextQty,
        });
      }
      guestCartStorage.set(guestLines);
      return buildGuestCartFromApi();
    }

    await delayMock(100);
    const db = getMockDb();
    const variant = db.products.flatMap((p) => p.variants).find((v) => v.id === productVariantId);
    if (!variant) {
      throw new ApiError({ status: 404, message: "Varian ukuran produk tidak ditemukan." });
    }
    if (variant.stockQty <= 0) {
      throw new ApiError({
        status: 409,
        message: "Stok varian ukuran ini sudah habis.",
        errorCode: "OUT_OF_STOCK",
      });
    }

    const { userId, lines } = resolveUserLines(db);
    const nextLines = [...lines];
    const existingIdx = nextLines.findIndex((l) => l.productVariantId === productVariantId);
    const currentQty = existingIdx >= 0 ? nextLines[existingIdx].quantity : 0;
    const requestedTotal = currentQty + quantity;
    if (requestedTotal > variant.stockQty) {
      throw new ApiError({
        status: 409,
        message: `Stok tersisa untuk ukuran ${variant.size} hanya ${variant.stockQty} pcs.`,
        errorCode: "INSUFFICIENT_STOCK",
      });
    }

    if (existingIdx >= 0) {
      nextLines[existingIdx] = { productVariantId, quantity: requestedTotal };
    } else {
      nextLines.push({ productVariantId, quantity: requestedTotal });
    }

    persistLines(db, userId, nextLines);
    return buildCartPayload(db, nextLines);
  },

  async updateItem(itemIdOrVariantId: string, quantity: number): Promise<Cart> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new ApiError({
        status: 422,
        message: "Kuantitas tidak boleh kurang dari 1.",
        errorCode: "INVALID_QUANTITY",
      });
    }

    const token = tokenStorage.get();
    if (!USE_MOCK) {
      if (token) {
        const res = await httpRequest<Cart>(`/cart/items/${encodeURIComponent(itemIdOrVariantId)}`, {
          method: "PATCH",
          body: { quantity },
        });
        return res.data;
      }

      const variantId = itemIdOrVariantId.startsWith("ci-")
        ? itemIdOrVariantId.slice(3)
        : itemIdOrVariantId;
      const prodRes = await catalogService.getProducts({ limit: 50 });
      const variant = prodRes.items
        .flatMap((p) => p.variants)
        .find((v) => v.id === variantId);
      if (!variant) {
        throw new ApiError({ status: 404, message: "Item keranjang tidak ditemukan." });
      }
      if (quantity > variant.stockQty) {
        throw new ApiError({
          status: 409,
          message: `Maksimum stok tersedia hanya ${variant.stockQty} pcs.`,
          errorCode: "INSUFFICIENT_STOCK",
        });
      }
      const next = guestCartStorage
        .get()
        .map((g) => (g.productVariantId === variantId ? { ...g, quantity } : g));
      guestCartStorage.set(next);
      return buildGuestCartFromApi();
    }

    await delayMock(80);
    const db = getMockDb();
    const variantId = itemIdOrVariantId.startsWith("ci-")
      ? itemIdOrVariantId.slice(3)
      : itemIdOrVariantId;
    const variant = db.products.flatMap((p) => p.variants).find((v) => v.id === variantId);
    if (!variant) {
      throw new ApiError({ status: 404, message: "Item keranjang tidak ditemukan." });
    }
    if (quantity > variant.stockQty) {
      throw new ApiError({
        status: 409,
        message: `Maksimum stok tersedia hanya ${variant.stockQty} pcs.`,
        errorCode: "INSUFFICIENT_STOCK",
      });
    }

    const { userId, lines } = resolveUserLines(db);
    const nextLines = lines.map((l) =>
      l.productVariantId === variantId ? { ...l, quantity } : l
    );
    persistLines(db, userId, nextLines);
    return buildCartPayload(db, nextLines);
  },

  async removeItem(itemIdOrVariantId: string): Promise<Cart> {
    const token = tokenStorage.get();
    if (!USE_MOCK) {
      if (token) {
        const res = await httpRequest<Cart>(`/cart/items/${encodeURIComponent(itemIdOrVariantId)}`, {
          method: "DELETE",
        });
        return res.data;
      }
      const variantId = itemIdOrVariantId.startsWith("ci-")
        ? itemIdOrVariantId.slice(3)
        : itemIdOrVariantId;
      const next = guestCartStorage.get().filter((g) => g.productVariantId !== variantId);
      guestCartStorage.set(next);
      return buildGuestCartFromApi();
    }

    await delayMock(80);
    const db = getMockDb();
    const variantId = itemIdOrVariantId.startsWith("ci-")
      ? itemIdOrVariantId.slice(3)
      : itemIdOrVariantId;
    const { userId, lines } = resolveUserLines(db);
    const nextLines = lines.filter((l) => l.productVariantId !== variantId);
    persistLines(db, userId, nextLines);
    return buildCartPayload(db, nextLines);
  },

  async syncGuestCart(items: GuestCartItem[]): Promise<CartSyncResponse> {
    if (!USE_MOCK) {
      const res = await httpRequest<CartSyncResponse>("/cart/sync", {
        method: "POST",
        body: { items },
      });
      guestCartStorage.clear();
      return res.data;
    }

    await delayMock(120);
    const db = getMockDb();
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) {
      return { cart: buildCartPayload(db, []), adjustments: [] };
    }

    const existing = [...(db.cartsByUserId[user.id] ?? [])];
    const adjustments: string[] = [];

    for (const guestItem of items) {
      const product = db.products.find((p) =>
        p.variants.some((v) => v.id === guestItem.productVariantId)
      );
      const variant = product?.variants.find((v) => v.id === guestItem.productVariantId);
      if (!product || !variant || variant.stockQty <= 0) {
        adjustments.push(
          `${product?.name || "Produk"} ukuran ${variant?.size || "-"} dilewati karena stok habis.`
        );
        continue;
      }

      const idx = existing.findIndex((e) => e.productVariantId === variant.id);
      const combined = (idx >= 0 ? existing[idx].quantity : 0) + guestItem.quantity;
      const clamped = Math.min(combined, variant.stockQty);
      if (clamped < combined) {
        adjustments.push(
          `Jumlah ${product.name} (${variant.size}) disesuaikan menjadi ${clamped} sesuai sisa stok.`
        );
      }
      if (idx >= 0) {
        existing[idx] = { productVariantId: variant.id, quantity: clamped };
      } else {
        existing.push({ productVariantId: variant.id, quantity: clamped });
      }
    }

    db.cartsByUserId[user.id] = existing;
    saveMockDb(db);
    guestCartStorage.clear();

    return {
      cart: buildCartPayload(db, existing),
      adjustments,
    };
  },
};
