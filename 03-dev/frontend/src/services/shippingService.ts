import { httpRequest } from "@/lib/httpClient";
import { tokenStorage } from "@/lib/storage";
import { delayMock, findCurrentMockUser, getMockDb } from "@/mocks/mockStore";
import { ApiError } from "@/types/api";
import type { ShippingRate } from "@/types/order";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

export const shippingService = {
  async getRates(addressId: string): Promise<ShippingRate[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<ShippingRate[]>("/shipping/rates", {
        method: "POST",
        body: { addressId },
      });
      return res.data;
    }

    await delayMock(160);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });

    const db = getMockDb();
    if (db.flags.simulateBiteship502) {
      throw new ApiError({
        status: 502,
        message: "Layanan ongkir Biteship sedang timeout. Silakan coba lagi.",
        errorCode: "BITESHIP_UPSTREAM_TIMEOUT",
      });
    }

    const address = db.addresses.find((a) => a.id === addressId && a.userId === user.id);
    if (!address) {
      throw new ApiError({
        status: 422,
        message: "Alamat pengiriman tidak valid.",
        errors: { addressId: "Alamat tujuan tidak ditemukan." },
      });
    }

    const cartLines = db.cartsByUserId[user.id] ?? [];
    const totalWeightGram = cartLines.reduce((acc, l) => {
      const prod = db.products.find((p) => p.variants.some((v) => v.id === l.productVariantId));
      return acc + (prod?.weightGram ?? 350) * l.quantity;
    }, 0);
    const kg = Math.max(1, Math.ceil((totalWeightGram || 350) / 1000));
    const isSurabaya = address.cityName.toLowerCase().includes("surabaya");
    const zoneFactor = isSurabaya ? 1.45 : 1;

    return [
      {
        courierCompany: "jne",
        courierName: "JNE",
        courierService: "reg",
        serviceName: "JNE Reguler",
        duration: isSurabaya ? "3-4 hari" : "2-3 hari",
        price: Math.round(15000 * kg * zoneFactor / 1000) * 1000,
      },
      {
        courierCompany: "sicepat",
        courierName: "SiCepat",
        courierService: "best",
        serviceName: "SiCepat BEST",
        duration: "1-2 hari",
        price: Math.round(22000 * kg * zoneFactor / 1000) * 1000,
      },
      {
        courierCompany: "jnt",
        courierName: "J&T Express",
        courierService: "ez",
        serviceName: "J&T EZ",
        duration: isSurabaya ? "3-4 hari" : "2-3 hari",
        price: Math.round(16000 * kg * zoneFactor / 1000) * 1000,
      },
      {
        courierCompany: "anteraja",
        courierName: "Anteraja",
        courierService: "reg",
        serviceName: "Anteraja Reguler",
        duration: "2-4 hari",
        price: Math.round(14000 * kg * zoneFactor / 1000) * 1000,
      },
    ];
  },
};
