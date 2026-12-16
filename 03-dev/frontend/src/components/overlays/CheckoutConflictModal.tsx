"use client";

import { AlertOctagon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";

export function CheckoutConflictModal() {
  const { activeOverlay, payload, closeOverlay, openOverlay } = useOverlay();
  const { refreshCart } = useCart();

  const isOpen = activeOverlay === "OV07";
  const errorCode =
    typeof payload?.errorCode === "string" ? payload.errorCode : "DROP_QUOTA_EXHAUSTED";
  const message =
    typeof payload?.message === "string"
      ? payload.message
      : "Terjadi konflik ketersediaan kuota atau stok saat checkout.";
  const onContinueNormalPrice = payload?.onContinueNormalPrice as (() => void) | undefined;

  const isQuotaExhausted = errorCode === "DROP_QUOTA_EXHAUSTED";

  const handleBackToCart = async () => {
    await refreshCart();
    openOverlay("OV01");
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeOverlay}
      title={isQuotaExhausted ? "KUOTA PROMO 50% PENUH (409)" : "STOK VARIAN HABIS (409)"}
      maxWidthClass="max-w-md"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-4 text-xs text-[var(--color-danger-fg)]">
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.5} />
          <div className="space-y-1">
            <p className="font-semibold uppercase tracking-[0.04em]">
              {isQuotaExhausted ? "SLOT 3 PEMBELI TERCEPAT SUDAH TERISI" : "PERUBAHAN STOK REAL-TIME"}
            </p>
            <p className="leading-relaxed">{message}</p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[var(--color-ink-secondary)]">
          {isQuotaExhausted
            ? "Anda tetap dapat melanjutkan pembelian artikel ini dengan harga normal, atau kembali meninjau keranjang belanja."
            : "Silakan periksa kembali keranjang belanja Anda untuk melihat sisa stok varian yang masih tersedia."}
        </p>

        <div className="flex flex-col gap-2">
          {isQuotaExhausted && onContinueNormalPrice ? (
            <Button
              type="button"
              variant="primary"
              fullWidth
              onClick={() => {
                closeOverlay();
                onContinueNormalPrice();
              }}
            >
              LANJUT HARGA NORMAL
            </Button>
          ) : null}
          <Button
            type="button"
            variant={isQuotaExhausted && onContinueNormalPrice ? "outline" : "primary"}
            fullWidth
            onClick={() => void handleBackToCart()}
          >
            KEMBALI KE KERANJANG
          </Button>
        </div>
      </div>
    </Modal>
  );
}
