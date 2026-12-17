"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { orderService } from "@/services/orderService";
import type { Order } from "@/types/order";

export function CancelOrderModal() {
  const { activeOverlay, payload, closeOverlay } = useOverlay();
  const { refreshCart, refreshPendingOrder } = useCart();
  const isOpen = activeOverlay === "OV05";

  const orderCode = typeof payload?.orderCode === "string" ? payload.orderCode : "";
  const promoApplied = Boolean(payload?.promoApplied);
  const onCancelled = payload?.onCancelled as ((order: Order) => void) | undefined;

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const handleConfirmCancel = async () => {
    if (!orderCode) return;
    setIsLoading(true);
    setError("");
    try {
      const cancelled = await orderService.cancelOrder(orderCode);
      await Promise.all([refreshCart(), refreshPendingOrder()]);
      onCancelled?.(cancelled);
      window.dispatchEvent(new CustomEvent("pumve:order-updated", { detail: cancelled }));
      window.dispatchEvent(
        new CustomEvent("pumve:toast", {
          detail: {
            message: "Pesanan dibatalkan. Barang telah dikembalikan ke keranjang Anda.",
          },
        })
      );
      closeOverlay();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membatalkan pesanan. Silakan coba lagi.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeOverlay}
      title="KONFIRMASI PEMBATALAN PESANAN"
      subtitle={orderCode ? `Nomor Pesanan: ${orderCode}` : undefined}
      maxWidthClass="max-w-md"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3 border border-[var(--color-warning-fg)]/30 bg-[var(--color-warning-bg)] p-3.5 text-xs text-[var(--color-warning-fg)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
          <p className="leading-relaxed">
            {promoApplied
              ? "Pesanan yang dibatalkan tidak dapat dikembalikan dan potongan promo tidak lagi terikat. Barang akan otomatis dikembalikan ke keranjang Anda."
              : "Pesanan yang dibatalkan tidak dapat dikembalikan, namun barang Anda akan otomatis masuk kembali ke keranjang."}
          </p>
        </div>

        {error ? (
          <p role="alert" className="text-xs font-medium text-[var(--color-danger-fg)]">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={closeOverlay} disabled={isLoading}>
            KEMBALI
          </Button>
          <Button
            type="button"
            variant="danger"
            isLoading={isLoading}
            onClick={() => void handleConfirmCancel()}
          >
            YA, BATALKAN PESANAN
          </Button>
        </div>
      </div>
    </Modal>
  );
}
