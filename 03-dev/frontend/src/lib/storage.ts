import type { User } from "@/types/auth";
import type { GuestCartItem } from "@/types/cart";

export const STORAGE_KEYS = {
  TOKEN: "pumve_token",
  USER: "pumve_user",
  GUEST_CART: "pumve_guest_cart",
  MOCK_DB: "pumve_mock_db_v1",
} as const;

const isBrowser = (): boolean => typeof window !== "undefined" && typeof window.localStorage !== "undefined";

export function readStorageJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorageJson<T>(key: string, value: T): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function removeStorageItem(key: string): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export const tokenStorage = {
  get: (): string | null => {
    if (!isBrowser()) return null;
    try {
      return window.localStorage.getItem(STORAGE_KEYS.TOKEN);
    } catch {
      return null;
    }
  },
  set: (token: string): void => {
    if (!isBrowser()) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.TOKEN, token);
    } catch {
      // Ignore
    }
  },
  clear: (): void => removeStorageItem(STORAGE_KEYS.TOKEN),
};

export const userStorage = {
  get: (): User | null => readStorageJson<User | null>(STORAGE_KEYS.USER, null),
  set: (user: User): void => writeStorageJson(STORAGE_KEYS.USER, user),
  clear: (): void => removeStorageItem(STORAGE_KEYS.USER),
};

export const guestCartStorage = {
  get: (): GuestCartItem[] => readStorageJson<GuestCartItem[]>(STORAGE_KEYS.GUEST_CART, []),
  set: (items: GuestCartItem[]): void => writeStorageJson(STORAGE_KEYS.GUEST_CART, items),
  clear: (): void => removeStorageItem(STORAGE_KEYS.GUEST_CART),
};
