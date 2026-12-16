import { httpRequest } from "@/lib/httpClient";
import { generateIdempotencyKey } from "@/lib/idempotency";
import { tokenStorage } from "@/lib/storage";
import {
  delayMock,
  findCurrentMockUser,
  getMockDb,
  recomputeProductSoldOut,
  saveMockDb,
} from "@/mocks/mockStore";
import { ApiError } from "@/types/api";
import type {
  CreateOrderInput,
  CreateOrderResponse,
  Order,
  OrderItemSnapshot,
  OrderTracking,
} from "@/types/order";
import { shippingService } from "./shippingService";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

export const orderService = {
  async createOrder(
    input: CreateOrderInput,
    idempotencyKey = generateIdempotencyKey()
  ): Promise<CreateOrderResponse> {
    if (!USE_MOCK) {
      const res = await httpRequest<Order>("/orders", {
        method: "POST",
        body: input,
        idempotencyKey,
      });
      return { order: res.data, message: res.message };
    }

    await delayMock(200);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun sebelum checkout." });

    const db = getMockDb();
    if (db.flags.simulateStockConflict) {
      throw new ApiError({
        status: 409,
        message: "Stok varian di keranjang baru saja habis dibeli pelanggan lain.",
        errorCode: "OUT_OF_STOCK",
      });
    }

    const address = db.addresses.find((a) => a.id === input.addressId && a.userId === user.id);
    if (!address) {
      throw new ApiError({
        status: 422,
        message: "Alamat pengiriman tidak ditemukan.",
        errors: { addressId: "Alamat tidak valid." },
      });
    }

    const lines = db.cartsByUserId[user.id] ?? [];
    if (lines.length === 0) {
      throw new ApiError({ status: 422, message: "Keranjang belanja kosong." });
    }

    const rates = await shippingService.getRates(address.id);
    const matchedRate = rates.find(
      (r) =>
        r.courierCompany === input.courierCompany && r.courierService === input.courierService
    );
    if (!matchedRate) {
      throw new ApiError({
        status: 422,
        message: "Layanan kurir yang dipilih tidak tersedia.",
        errors: { courierService: "Pilih layanan kurir yang tersedia." },
      });
    }

    const drop = input.dropCampaignId
      ? db.drops.find((d) => d.id === input.dropCampaignId)
      : db.drops.find((d) => d.isActive && d.status === "LIVE");

    const wantsPromo = Boolean(drop) && !input.continueNormalPrice;
    const alreadyClaimed = drop
      ? db.orders.some(
          (o) =>
            o.userId === user.id &&
            o.dropCampaignId === drop.id &&
            o.status !== "CANCELLED"
        )
      : false;

    if (wantsPromo && drop && (db.flags.simulateQuotaConflict || drop.remainingQuota <= 0)) {
      throw new ApiError({
        status: 409,
        message: "Kuota diskon 50% untuk 3 pembeli tercepat baru saja penuh.",
        errorCode: "DROP_QUOTA_EXHAUSTED",
        data: { errorCode: "DROP_QUOTA_EXHAUSTED", canContinueNormalPrice: true },
      });
    }

    let promoApplied = false;
    let totalDiscount = 0;
    let subtotal = 0;
    const snapshots: OrderItemSnapshot[] = [];

    for (const line of lines) {
      const pIdx = db.products.findIndex((p) =>
        p.variants.some((v) => v.id === line.productVariantId)
      );
      if (pIdx === -1) continue;
      const product = db.products[pIdx];
      const vIdx = product.variants.findIndex((v) => v.id === line.productVariantId);
      const variant = product.variants[vIdx];

      if (variant.stockQty < line.quantity) {
        throw new ApiError({
          status: 409,
          message: `Stok ${product.name} (${variant.size}) tidak mencukupi (${variant.stockQty} tersisa).`,
          errorCode: "OUT_OF_STOCK",
        });
      }

      const unitPrice = variant.priceOverride ?? product.basePrice;
      let itemDiscount = 0;
      if (
        wantsPromo &&
        drop &&
        !alreadyClaimed &&
        !promoApplied &&
        product.isFirstDropEligible &&
        drop.remainingQuota > 0
      ) {
        itemDiscount = Math.round((unitPrice * drop.discountPercent) / 100);
        promoApplied = true;
      }

      subtotal += unitPrice * line.quantity;
      totalDiscount += itemDiscount;
      snapshots.push({
        id: `oi-${Date.now()}-${vIdx}`,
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
        discountAmount: itemDiscount,
        quantity: line.quantity,
        weightGram: product.weightGram,
      });

      // Atomic stock decrement
      db.products[pIdx].variants[vIdx] = {
        ...variant,
        stockQty: variant.stockQty - line.quantity,
      };
      db.products[pIdx] = recomputeProductSoldOut(db.products[pIdx]);
    }

    if (promoApplied && drop) {
      drop.remainingQuota = Math.max(0, drop.remainingQuota - 1);
    }

    const orderSeq = String(db.orders.length + 1).padStart(4, "0");
    const orderCode = `PMV-20261216-${orderSeq}`;
    const expireMinutes = promoApplied ? 15 : 30;
    const order: Order = {
      id: `ord-${Date.now()}`,
      orderCode,
      userId: user.id,
      customerName: user.fullName,
      customerEmail: user.email,
      customerPhone: user.phone,
      dropCampaignId: promoApplied && drop ? drop.id : null,
      status: "PENDING_PAYMENT",
      promoApplied,
      subtotalAmount: subtotal,
      discountAmount: totalDiscount,
      shippingCost: matchedRate.price,
      totalAmount: Math.max(0, subtotal - totalDiscount + matchedRate.price),
      courierCompany: matchedRate.courierCompany,
      courierService: matchedRate.courierService,
      trackingNumber: null,
      shippingAddress: {
        recipientName: address.recipientName,
        phone: address.phone,
        provinceName: address.provinceName,
        cityName: address.cityName,
        districtName: address.districtName,
        postalCode: address.postalCode,
        biteshipAreaId: address.biteshipAreaId,
        addressDetail: address.addressDetail,
      },
      payment: {
        snapToken: `mock-snap-${orderCode}`,
        redirectUrl: `https://app.sandbox.midtrans.com/snap/v4/redirection/${orderCode}`,
      },
      items: snapshots,
      expiresAt: new Date(Date.now() + expireMinutes * 60_000).toISOString(),
      paidAt: null,
      cancelledAt: null,
      createdAt: new Date().toISOString(),
    };

    db.orders.unshift(order);
    db.cartsByUserId[user.id] = [];
    saveMockDb(db);

    return {
      order,
      message: promoApplied
        ? "Pesanan berhasil dibuat. Slot diskon 50% First-Drop berhasil diamankan selama 15 menit."
        : "Pesanan berhasil dibuat. Selesaikan pembayaran dalam 30 menit.",
    };
  },

  async listOrders(): Promise<Order[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<Order[]>("/orders", { method: "GET" });
      return res.data;
    }

    await delayMock(100);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });
    return getMockDb().orders.filter((o) => o.userId === user.id);
  },

  async getOrderByCode(orderCode: string): Promise<Order> {
    if (!USE_MOCK) {
      const res = await httpRequest<Order>(`/orders/${encodeURIComponent(orderCode)}`, {
        method: "GET",
      });
      return res.data;
    }

    await delayMock(80);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });

    const order = getMockDb().orders.find((o) => o.orderCode === orderCode);
    if (!order) {
      throw new ApiError({ status: 404, message: "Pesanan tidak ditemukan." });
    }
    if (user.role !== "ADMIN" && order.userId !== user.id) {
      throw new ApiError({ status: 403, message: "Anda tidak memiliki akses ke pesanan ini." });
    }
    return order;
  },

  async cancelOrder(orderCode: string): Promise<Order> {
    if (!USE_MOCK) {
      const res = await httpRequest<Order>(`/orders/${encodeURIComponent(orderCode)}/cancel`, {
        method: "POST",
      });
      return res.data;
    }

    await delayMock(120);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });

    const db = getMockDb();
    const oIdx = db.orders.findIndex((o) => o.orderCode === orderCode);
    if (oIdx === -1) throw new ApiError({ status: 404, message: "Pesanan tidak ditemukan." });

    const order = db.orders[oIdx];
    if (user.role !== "ADMIN" && order.userId !== user.id) {
      throw new ApiError({ status: 403, message: "Akses ditolak." });
    }
    if (order.status !== "PENDING_PAYMENT") {
      throw new ApiError({
        status: 409,
        message: "Hanya pesanan menunggu pembayaran yang bisa dibatalkan mandiri.",
      });
    }

    // Restore stock and drop promo quota
    for (const item of order.items) {
      const pIdx = db.products.findIndex((p) => p.id === item.productId);
      if (pIdx >= 0) {
        const vIdx = db.products[pIdx].variants.findIndex(
          (v) => v.id === item.productVariantId
        );
        if (vIdx >= 0) {
          db.products[pIdx].variants[vIdx].stockQty += item.quantity;
          db.products[pIdx] = recomputeProductSoldOut(db.products[pIdx]);
        }
      }
    }

    if (order.promoApplied && order.dropCampaignId) {
      const drop = db.drops.find((d) => d.id === order.dropCampaignId);
      if (drop) {
        drop.remainingQuota = Math.min(drop.maxQuota, drop.remainingQuota + 1);
      }
    }

    db.orders[oIdx] = {
      ...order,
      status: "CANCELLED",
      expiresAt: null,
      cancelledAt: new Date().toISOString(),
    };
    saveMockDb(db);
    return db.orders[oIdx];
  },

  async getTracking(orderCode: string): Promise<OrderTracking> {
    if (!USE_MOCK) {
      const res = await httpRequest<OrderTracking>(
        `/orders/${encodeURIComponent(orderCode)}/tracking`,
        { method: "GET" }
      );
      return res.data;
    }

    await delayMock(100);
    const order = await this.getOrderByCode(orderCode);
    const db = getMockDb();
    const customHistory = db.trackingMap[orderCode] ?? [
      {
        status: order.status,
        note: order.trackingNumber
          ? `Nomor resi ${order.trackingNumber} tercatat di sistem kurir.`
          : "Menunggu pengiriman oleh studio PUMVE.",
        location: "Bandung — Studio PUMVE",
        updatedAt: order.createdAt,
      },
    ];

    return {
      orderCode: order.orderCode,
      courierCompany: order.courierCompany,
      courierService: order.courierService,
      trackingNumber: order.trackingNumber || "-",
      status: order.status,
      history: customHistory,
    };
  },

  async syncPaymentStatus(orderCode: string): Promise<Order> {
    if (!USE_MOCK) {
      const res = await httpRequest<Order>(`/orders/${encodeURIComponent(orderCode)}/sync-payment`, {
        method: "POST",
      });
      return res.data;
    }
    return this.getOrderByCode(orderCode);
  },

  async simulateSandboxPayment(orderCode: string): Promise<Order> {
    if (!USE_MOCK) {
      const res = await httpRequest<Order>("/dev/midtrans/simulate-settlement", {
        method: "POST",
        body: { orderCode },
      });
      return res.data;
    }
    return this.mockPayOrder(orderCode);
  },

  async mockPayOrder(orderCode: string): Promise<Order> {
    if (!USE_MOCK) {
      return this.simulateSandboxPayment(orderCode);
    }

    await delayMock(200);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });

    const db = getMockDb();
    const oIdx = db.orders.findIndex((o) => o.orderCode === orderCode);
    if (oIdx === -1) throw new ApiError({ status: 404, message: "Pesanan tidak ditemukan." });
    const order = db.orders[oIdx];
    if (order.userId !== user.id && user.role !== "ADMIN") {
      throw new ApiError({ status: 403, message: "Akses ditolak." });
    }
    if (order.status !== "PENDING_PAYMENT") {
      return order;
    }

    db.orders[oIdx] = {
      ...order,
      status: "PAID",
      expiresAt: null,
      paidAt: new Date().toISOString(),
    };
    saveMockDb(db);
    return db.orders[oIdx];
  },
};
