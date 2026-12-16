import { httpRequest } from "@/lib/httpClient";
import { tokenStorage } from "@/lib/storage";
import { delayMock, findCurrentMockUser, getMockDb, saveMockDb } from "@/mocks/mockStore";
import { SEED_BITESHIP_AREAS } from "@/mocks/seed";
import { ApiError, type FieldErrors } from "@/types/api";
import type { AddressInput, BiteshipArea, UserAddress } from "@/types/address";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

function validateAddress(input: AddressInput): FieldErrors | null {
  const errors: FieldErrors = {};
  if (!input.recipientName || input.recipientName.trim().length < 2) {
    errors.recipientName = "Nama penerima wajib diisi.";
  }
  const phoneClean = (input.phone || "").replace(/[^0-9+]/g, "");
  if (phoneClean.length < 10) {
    errors.phone = "Nomor telepon tidak valid (min. 10 digit).";
  }
  if (!/^\d{5}$/.test(input.postalCode || "")) {
    errors.postalCode = "Kode pos wajib tepat 5 digit angka.";
  }
  if (!input.biteshipAreaId) {
    errors.biteshipAreaId = "Pilih kecamatan / kode pos dari daftar Biteship.";
  }
  if (!input.addressDetail || input.addressDetail.trim().length < 6) {
    errors.addressDetail = "Detail alamat jalan wajib diisi lengkap.";
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export const addressService = {
  async listAddresses(): Promise<UserAddress[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<UserAddress[]>("/me/addresses", { method: "GET" });
      return res.data;
    }

    await delayMock(80);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });
    const db = getMockDb();
    return db.addresses.filter((a) => a.userId === user.id);
  },

  async createAddress(input: AddressInput): Promise<UserAddress> {
    if (!USE_MOCK) {
      const res = await httpRequest<UserAddress>("/me/addresses", {
        method: "POST",
        body: input,
      });
      return res.data;
    }

    await delayMock(120);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });
    const errors = validateAddress(input);
    if (errors) {
      throw new ApiError({ status: 422, message: "Validasi alamat gagal.", errors });
    }

    const db = getMockDb();
    const userAddrs = db.addresses.filter((a) => a.userId === user.id);
    const makePrimary = input.isPrimary || userAddrs.length === 0;
    if (makePrimary) {
      db.addresses = db.addresses.map((a) =>
        a.userId === user.id ? { ...a, isPrimary: false } : a
      );
    }

    const created: UserAddress = {
      id: `addr-${Date.now()}`,
      userId: user.id,
      ...input,
      isPrimary: makePrimary,
      createdAt: new Date().toISOString(),
    };
    db.addresses.unshift(created);
    saveMockDb(db);
    return created;
  },

  async updateAddress(id: string, input: Partial<AddressInput>): Promise<UserAddress> {
    if (!USE_MOCK) {
      const res = await httpRequest<UserAddress>(`/me/addresses/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: input,
      });
      return res.data;
    }

    await delayMock(100);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });

    const db = getMockDb();
    const idx = db.addresses.findIndex((a) => a.id === id && a.userId === user.id);
    if (idx === -1) throw new ApiError({ status: 404, message: "Alamat tidak ditemukan." });

    const merged: UserAddress = { ...db.addresses[idx], ...input };
    const errors = validateAddress(merged);
    if (errors) {
      throw new ApiError({ status: 422, message: "Validasi alamat gagal.", errors });
    }

    if (input.isPrimary) {
      db.addresses = db.addresses.map((a) =>
        a.userId === user.id ? { ...a, isPrimary: false } : a
      );
    }
    db.addresses[idx] = merged;
    saveMockDb(db);
    return merged;
  },

  async deleteAddress(id: string): Promise<void> {
    if (!USE_MOCK) {
      await httpRequest<null>(`/me/addresses/${encodeURIComponent(id)}`, { method: "DELETE" });
      return;
    }

    await delayMock(80);
    const user = findCurrentMockUser(tokenStorage.get());
    if (!user) throw new ApiError({ status: 401, message: "Harap masuk akun terlebih dahulu." });
    const db = getMockDb();
    const exists = db.addresses.some((a) => a.id === id && a.userId === user.id);
    if (!exists) throw new ApiError({ status: 404, message: "Alamat tidak ditemukan." });
    db.addresses = db.addresses.filter((a) => a.id !== id);
    saveMockDb(db);
  },

  async searchAreas(query: string): Promise<BiteshipArea[]> {
    if (!USE_MOCK) {
      const res = await httpRequest<BiteshipArea[]>(
        `/shipping/areas?input=${encodeURIComponent(query)}`,
        { method: "GET" }
      );
      return res.data;
    }

    await delayMock(90);
    const q = query.trim().toLowerCase();
    if (!q) return SEED_BITESHIP_AREAS;
    return SEED_BITESHIP_AREAS.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.cityName.toLowerCase().includes(q) ||
        a.districtName.toLowerCase().includes(q) ||
        a.postalCode.includes(q)
    );
  },
};
