"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { cartService } from "@/services/cartService";
import { orderService } from "@/services/orderService";
import type { Cart } from "@/types/cart";
import type { Order } from "@/types/order";
import { useAuth } from "./AuthContext";

const EMPTY_CART: Cart = {
  items: [],
  totalItems: 0,
  totalWeightGram: 0,
  subtotalAmount: 0,
  estimatedDropDiscount: 0,
  hasActiveDropPromo: false,
};

export interface CartContextValue {
  cart: Cart;
  isLoading: boolean;
  isUpdating: boolean;
  latestPendingOrder: Order | null;
  refreshCart: () => Promise<void>;
  refreshPendingOrder: () => Promise<void>;
  addItem: (productVariantId: string, quantity?: number) => Promise<void>;
  updateItem: (itemIdOrVariantId: string, quantity: number) => Promise<void>;
  removeItem: (itemIdOrVariantId: string) => Promise<void>;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, isAdmin, user } = useAuth();
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [latestPendingOrder, setLatestPendingOrder] = useState<Order | null>(null);

  const refreshCart = useCallback(async () => {
    if (isAdmin) {
      setCart(EMPTY_CART);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const next = await cartService.getCart();
      setCart(next);
    } catch {
      setCart(EMPTY_CART);
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin]);

  const refreshPendingOrder = useCallback(async () => {
    if (!isAuthenticated || isAdmin) {
      setLatestPendingOrder(null);
      return;
    }
    try {
      const orders = await orderService.listOrders();
      const pending = orders.find((o) => o.status === "PENDING_PAYMENT" && o.expiresAt);
      setLatestPendingOrder(pending ?? null);
    } catch {
      setLatestPendingOrder(null);
    }
  }, [isAdmin, isAuthenticated]);

  useEffect(() => {
    const onCartSynced = (e: Event) => {
      const synced = (e as CustomEvent<Cart>).detail;
      if (synced) {
        setCart(synced);
        setIsLoading(false);
      }
    };
    window.addEventListener("pumve:cart-synced", onCartSynced);
    return () => window.removeEventListener("pumve:cart-synced", onCartSynced);
  }, []);

  useEffect(() => {
    let mounted = true;
    const t = setTimeout(() => {
      if (!mounted) return;
      if (isAdmin) {
        setCart(EMPTY_CART);
        setLatestPendingOrder(null);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      void cartService
        .getCart()
        .then((next) => {
          if (mounted) setCart(next);
        })
        .catch(() => {
          if (mounted) setCart(EMPTY_CART);
        })
        .finally(() => {
          if (mounted) setIsLoading(false);
        });

      if (isAuthenticated) {
        void orderService
          .listOrders()
          .then((orders) => {
            if (!mounted) return;
            const pending = orders.find((o) => o.status === "PENDING_PAYMENT" && o.expiresAt);
            setLatestPendingOrder(pending ?? null);
          })
          .catch(() => {
            if (mounted) setLatestPendingOrder(null);
          });
      }
    }, 0);

    return () => {
      mounted = false;
      clearTimeout(t);
    };
  }, [isAdmin, isAuthenticated, user?.id]);

  const addItem = useCallback(async (productVariantId: string, quantity = 1) => {
    setIsUpdating(true);
    try {
      const next = await cartService.addItem(productVariantId, quantity);
      setCart(next);
    } finally {
      setIsUpdating(false);
    }
  }, []);

  const updateItem = useCallback(async (itemIdOrVariantId: string, quantity: number) => {
    setIsUpdating(true);
    try {
      const next = await cartService.updateItem(itemIdOrVariantId, quantity);
      setCart(next);
    } finally {
      setIsUpdating(false);
    }
  }, []);

  const removeItem = useCallback(async (itemIdOrVariantId: string) => {
    setIsUpdating(true);
    try {
      const next = await cartService.removeItem(itemIdOrVariantId);
      setCart(next);
    } finally {
      setIsUpdating(false);
    }
  }, []);

  return (
    <CartContext.Provider
      value={{
        cart,
        isLoading,
        isUpdating,
        latestPendingOrder: isAuthenticated ? latestPendingOrder : null,
        refreshCart,
        refreshPendingOrder,
        addItem,
        updateItem,
        removeItem,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart harus dipakai di dalam CartProvider.");
  return ctx;
}
