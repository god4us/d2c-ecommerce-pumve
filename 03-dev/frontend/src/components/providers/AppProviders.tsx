"use client";

import type { ReactNode } from "react";
import { AuthProvider } from "@/contexts/AuthContext";
import { CartProvider } from "@/contexts/CartContext";
import { OverlayProvider } from "@/contexts/OverlayContext";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <CartProvider>
        <OverlayProvider>{children}</OverlayProvider>
      </CartProvider>
    </AuthProvider>
  );
}
