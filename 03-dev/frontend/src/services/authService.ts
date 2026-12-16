import { httpRequest } from "@/lib/httpClient";
import { tokenStorage, userStorage } from "@/lib/storage";
import { delayMock, findCurrentMockUser, getMockDb, saveMockDb } from "@/mocks/mockStore";
import { ApiError, type FieldErrors } from "@/types/api";
import type { AuthPayload, LoginInput, RegisterInput, UpdateProfileInput, User } from "@/types/auth";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

function validateRegister(input: RegisterInput): FieldErrors | null {
  const errors: FieldErrors = {};
  if (!input.fullName || input.fullName.trim().length < 2) {
    errors.fullName = "Nama lengkap minimal 2 karakter.";
  }
  if (!input.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.email = "Format email tidak valid.";
  }
  if (!input.password || input.password.length < 8) {
    errors.password = "Password minimal 8 karakter.";
  }
  const cleanPhone = (input.phone || "").replace(/[^0-9+]/g, "");
  if (!cleanPhone || cleanPhone.length < 10 || cleanPhone.length > 15) {
    errors.phone = "Format nomor WhatsApp tidak valid (10–15 digit).";
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export const authService = {
  async register(input: RegisterInput): Promise<AuthPayload> {
    if (!USE_MOCK) {
      const res = await httpRequest<AuthPayload>("/auth/register", {
        method: "POST",
        body: input,
        skipAuth: true,
      });
      tokenStorage.set(res.data.token);
      userStorage.set(res.data.user);
      return res.data;
    }

    await delayMock();
    const fieldErrors = validateRegister(input);
    if (fieldErrors) {
      throw new ApiError({
        status: 422,
        message: "Validasi pendaftaran gagal.",
        errorCode: "VALIDATION_ERROR",
        errors: fieldErrors,
      });
    }

    const db = getMockDb();
    const normalizedEmail = input.email.trim().toLowerCase();
    if (db.accounts.some((acc) => acc.user.email.toLowerCase() === normalizedEmail)) {
      throw new ApiError({
        status: 409,
        message: "Email sudah terdaftar. Silakan masuk dengan akun Anda.",
        errorCode: "EMAIL_ALREADY_EXISTS",
        errors: { email: "Email sudah digunakan." },
      });
    }

    const newUser: User = {
      id: `usr-cust-${Date.now()}`,
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      phone: input.phone.trim(),
      role: "CUSTOMER",
      createdAt: new Date().toISOString(),
    };
    db.accounts.push({ user: newUser, password: input.password });
    db.cartsByUserId[newUser.id] = [];
    saveMockDb(db);

    const token = `mock-jwt::${newUser.id}::${newUser.role}`;
    tokenStorage.set(token);
    userStorage.set(newUser);
    return { token, user: newUser };
  },

  async login(input: LoginInput): Promise<AuthPayload> {
    if (!USE_MOCK) {
      const res = await httpRequest<AuthPayload>("/auth/login", {
        method: "POST",
        body: input,
        skipAuth: true,
      });
      tokenStorage.set(res.data.token);
      userStorage.set(res.data.user);
      return res.data;
    }

    await delayMock();
    const errors: FieldErrors = {};
    if (!input.email || !input.email.includes("@")) {
      errors.email = "Email wajib diisi dengan format benar.";
    }
    if (!input.password) {
      errors.password = "Password wajib diisi.";
    }
    if (Object.keys(errors).length > 0) {
      throw new ApiError({
        status: 422,
        message: "Validasi login gagal.",
        errorCode: "VALIDATION_ERROR",
        errors,
      });
    }

    const db = getMockDb();
    const account = db.accounts.find(
      (acc) => acc.user.email.toLowerCase() === input.email.trim().toLowerCase()
    );
    if (!account || account.password !== input.password) {
      throw new ApiError({
        status: 401,
        message: "Email atau password salah.",
        errorCode: "INVALID_CREDENTIALS",
      });
    }

    const token = `mock-jwt::${account.user.id}::${account.user.role}`;
    tokenStorage.set(token);
    userStorage.set(account.user);
    return { token, user: account.user };
  },

  async getMe(): Promise<User | null> {
    const token = tokenStorage.get();
    if (!token) return null;

    if (!USE_MOCK) {
      const res = await httpRequest<User>("/me", { method: "GET" });
      userStorage.set(res.data);
      return res.data;
    }

    await delayMock(80);
    const user = findCurrentMockUser(token);
    if (user) userStorage.set(user);
    return user;
  },

  async updateMe(input: UpdateProfileInput): Promise<User> {
    if (!USE_MOCK) {
      const res = await httpRequest<User>("/me", {
        method: "PATCH",
        body: input,
      });
      userStorage.set(res.data);
      return res.data;
    }

    await delayMock();
    const current = findCurrentMockUser(tokenStorage.get());
    if (!current) {
      throw new ApiError({ status: 401, message: "Sesi berakhir. Silakan masuk ulang." });
    }
    const cleanPhone = (input.phone || "").replace(/[^0-9+]/g, "");
    if (!input.fullName.trim() || cleanPhone.length < 10) {
      throw new ApiError({
        status: 422,
        message: "Data profil tidak valid.",
        errors: {
          ...(input.fullName.trim() ? {} : { fullName: "Nama lengkap wajib diisi." }),
          ...(cleanPhone.length >= 10 ? {} : { phone: "Nomor WhatsApp minimal 10 digit." }),
        },
      });
    }

    const db = getMockDb();
    const idx = db.accounts.findIndex((a) => a.user.id === current.id);
    if (idx === -1) throw new ApiError({ status: 404, message: "Akun tidak ditemukan." });
    const updated: User = {
      ...db.accounts[idx].user,
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
    };
    db.accounts[idx].user = updated;
    saveMockDb(db);
    userStorage.set(updated);
    return updated;
  },

  async forgotPassword(email: string): Promise<{ message: string; devResetUrl?: string }> {
    if (!USE_MOCK) {
      const res = await httpRequest<{ devResetUrl?: string }>("/auth/forgot-password", {
        method: "POST",
        body: { email },
        skipAuth: true,
      });
      return { message: res.message, devResetUrl: res.data?.devResetUrl };
    }
    await delayMock(120);
    return {
      message: "Jika email terdaftar di sistem kami, tautan atur ulang kata sandi telah dikirim.",
    };
  },

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    if (!USE_MOCK) {
      const res = await httpRequest<null>("/auth/reset-password", {
        method: "POST",
        body: { token, newPassword },
        skipAuth: true,
      });
      return { message: res.message };
    }
    await delayMock(120);
    return { message: "Kata sandi berhasil diperbarui." };
  },

  async googleLogin(idToken: string): Promise<AuthPayload> {
    if (!USE_MOCK) {
      const res = await httpRequest<AuthPayload>("/auth/google", {
        method: "POST",
        body: { idToken },
        skipAuth: true,
      });
      tokenStorage.set(res.data.token);
      userStorage.set(res.data.user);
      return res.data;
    }
    throw new ApiError({
      status: 501,
      message: "Login Google hanya tersedia saat terhubung ke backend.",
    });
  },

  logout(): void {
    tokenStorage.clear();
    userStorage.clear();
  },
};
