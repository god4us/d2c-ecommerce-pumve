"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { guestCartStorage, userStorage } from "@/lib/storage";
import { authService } from "@/services/authService";
import { cartService } from "@/services/cartService";
import type { LoginInput, RegisterInput, UpdateProfileInput, User } from "@/types/auth";

export interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  syncAdjustments: string[];
  clearSyncAdjustments: () => void;
  login: (input: LoginInput) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  googleLogin: (idToken: string) => Promise<User>;
  syncGuestCartAfterAuth: () => Promise<number>;
  updateProfile: (input: UpdateProfileInput) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [syncAdjustments, setSyncAdjustments] = useState<string[]>([]);

  const refreshUser = useCallback(async () => {
    try {
      const me = await authService.getMe();
      setUser(me);
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void authService
      .getMe()
      .then((me) => {
        if (!mounted) return;
        setUser(me ?? userStorage.get());
      })
      .catch(() => {
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const mergeGuestCartIfPresent = useCallback(async (): Promise<number> => {
    const guestItems = guestCartStorage.get();
    if (guestItems.length === 0) {
      try {
        const cart = await cartService.getCart();
        return cart.items.length;
      } catch {
        return 0;
      }
    }
    const syncRes = await cartService.syncGuestCart(guestItems);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("pumve:cart-synced", { detail: syncRes.cart }));
    }
    if (syncRes.adjustments.length > 0) {
      setSyncAdjustments(syncRes.adjustments);
    } else {
      setSyncAdjustments(["Keranjang belanja tamu berhasil digabungkan ke akun Anda."]);
    }
    return syncRes.cart.items.length;
  }, []);

  const login = useCallback(
    async (input: LoginInput) => {
      const res = await authService.login(input);
      if (res.user.role !== "ADMIN") {
        await mergeGuestCartIfPresent();
      }
      setUser(res.user);
      return res.user;
    },
    [mergeGuestCartIfPresent]
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const res = await authService.register(input);
      await mergeGuestCartIfPresent();
      setUser(res.user);
      return res.user;
    },
    [mergeGuestCartIfPresent]
  );

  const googleLogin = useCallback(
    async (idToken: string) => {
      const res = await authService.googleLogin(idToken);
      if (res.user.role !== "ADMIN") {
        await mergeGuestCartIfPresent();
      }
      setUser(res.user);
      return res.user;
    },
    [mergeGuestCartIfPresent]
  );

  const updateProfile = useCallback(async (input: UpdateProfileInput) => {
    const updated = await authService.updateMe(input);
    setUser(updated);
    return updated;
  }, []);

  const logout = useCallback(() => {
    authService.logout();
    setUser(null);
    setSyncAdjustments([]);
  }, []);

  const clearSyncAdjustments = useCallback(() => {
    setSyncAdjustments([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        isAdmin: user?.role === "ADMIN",
        syncAdjustments,
        clearSyncAdjustments,
        login,
        register,
        googleLogin,
        syncGuestCartAfterAuth: mergeGuestCartIfPresent,
        updateProfile,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth harus dipakai di dalam AuthProvider.");
  return ctx;
}
