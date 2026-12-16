"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type OverlayId =
  | "OV01" // Shopping Bag Slide-Over Drawer
  | "OV02" // Catalog Filter & Gender Sheet (Mobile)
  | "OV03" // Product Size Chart Modal
  | "OV04" // Address Form Modal (Biteship)
  | "OV05" // Self-Cancel Order Confirmation Dialog
  | "OV06" // Midtrans Snap Payment Gateway Modal
  | "OV07" // 409 Quota Exhausted Conflict Modal
  | "OV08" // Admin Product & SKU Variant Drawer
  | "OV09" // Admin Order Status & Resi Input Modal
  | "OV10" // Global Search Overlay
  | "OV11" // Mobile Navigation Drawer
  | "OV12" // Shipping, Returns & WhatsApp CS Modal
  | "OV13"; // Admin Create / Edit Drop Campaign Drawer

export interface OverlayState {
  activeOverlay: OverlayId | null;
  payload: Record<string, unknown> | null;
  openOverlay: (id: OverlayId, payload?: Record<string, unknown> | null) => void;
  closeOverlay: () => void;
}

const OverlayContext = createContext<OverlayState | null>(null);

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [activeOverlay, setActiveOverlay] = useState<OverlayId | null>(null);
  const [payload, setPayload] = useState<Record<string, unknown> | null>(null);

  const openOverlay = useCallback(
    (id: OverlayId, nextPayload: Record<string, unknown> | null = null) => {
      setActiveOverlay(id);
      setPayload(nextPayload);
    },
    []
  );

  const closeOverlay = useCallback(() => {
    setActiveOverlay(null);
    setPayload(null);
  }, []);

  return (
    <OverlayContext.Provider
      value={{
        activeOverlay,
        payload,
        openOverlay,
        closeOverlay,
      }}
    >
      {children}
    </OverlayContext.Provider>
  );
}

export function useOverlay(): OverlayState {
  const ctx = useContext(OverlayContext);
  if (!ctx) throw new Error("useOverlay harus dipakai di dalam OverlayProvider.");
  return ctx;
}
