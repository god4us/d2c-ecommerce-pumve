"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatIDR } from "@/lib/format";
import { orderService } from "@/services/orderService";
import type { Order } from "@/types/order";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";
const MIDTRANS_CLIENT_KEY = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || "";
const MIDTRANS_SNAP_URL =
  process.env.NEXT_PUBLIC_MIDTRANS_SNAP_URL || "https://app.sandbox.midtrans.com/snap/snap.js";
const HAS_REAL_CLIENT_KEY =
  Boolean(MIDTRANS_CLIENT_KEY) && !MIDTRANS_CLIENT_KEY.startsWith("SB-Mid-client-replace");

declare global {
  interface Window {
    snap?: {
      pay: (
        snapToken: string,
        callbacks?: {
          onSuccess?: () => void;
          onPending?: () => void;
          onError?: () => void;
          onClose?: () => void;
        }
      ) => void;
    };
  }
}

type PaymentChannel = "QRIS" | "VA_BCA" | "VA_MANDIRI" | "GOPAY";

export function MidtransSnapModal() {
  const router = useRouter();
  const { activeOverlay, payload, closeOverlay, openOverlay } = useOverlay();
  const { refreshCart, refreshPendingOrder } = useCart();

  const isOpen = activeOverlay === "OV06";
  const order = (payload?.order as Order | undefined) ?? undefined;
  const onPaid = payload?.onPaid as ((paid: Order) => void) | undefined;

  const [channel, setChannel] = useState<PaymentChannel>("QRIS");
  const [isPaying, setIsPaying] = useState(false);
  const [error, setError] = useState("");
  const [snapScriptReady, setSnapScriptReady] = useState(
    () => typeof window !== "undefined" && Boolean(window.snap)
  );

  useEffect(() => {
    if (USE_MOCK || !HAS_REAL_CLIENT_KEY || !isOpen) return;
    if (typeof window === "undefined" || window.snap) return;

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${MIDTRANS_SNAP_URL}"]`
    );
    if (existing) {
      const onLoad = () => setSnapScriptReady(Boolean(window.snap));
      existing.addEventListener("load", onLoad);
      return () => existing.removeEventListener("load", onLoad);
    }

    const script = document.createElement("script");
    script.src = MIDTRANS_SNAP_URL;
    script.setAttribute("data-client-key", MIDTRANS_CLIENT_KEY);
    script.async = true;
    script.onload = () => setSnapScriptReady(Boolean(window.snap));
    document.body.appendChild(script);
  }, [isOpen]);

  if (!order) return null;

  const handleSandboxPay = async () => {
    setIsPaying(true);
    setError("");
    try {
      const paid = await orderService.simulateSandboxPayment(order.orderCode);
      await refreshPendingOrder();
      onPaid?.(paid);
      closeOverlay();
      router.push(`/orders/${encodeURIComponent(order.orderCode)}/success`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses pembayaran.");
    } finally {
      setIsPaying(false);
    }
  };

  const handleMidtransSnapPay = () => {
    setError("");
    if (window.snap && order.payment?.snapToken) {
      const syncAndNotify = async (retryOnPending: boolean): Promise<Order | null> => {
        try {
          let latest = await orderService.syncPaymentStatus(order.orderCode);
          if (retryOnPending && latest.status === "PENDING_PAYMENT") {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            latest = await orderService.syncPaymentStatus(order.orderCode);
          }
          onPaid?.(latest);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("pumve:order-updated", { detail: latest }));
          }
          return latest;
        } catch {
          return null;
        }
      };

      window.snap.pay(order.payment.snapToken, {
        onSuccess: () => {
          void (async () => {
            await syncAndNotify(true);
            await refreshPendingOrder();
            closeOverlay();
            router.push(`/orders/${encodeURIComponent(order.orderCode)}/success`);
          })();
        },
        onPending: () => {
          void (async () => {
            const latest = await syncAndNotify(false);
            await refreshPendingOrder();
            closeOverlay();
            if (latest?.status === "PAID") {
              router.push(`/orders/${encodeURIComponent(order.orderCode)}/success`);
            } else {
              router.push(`/orders/${encodeURIComponent(order.orderCode)}?state=pending`);
            }
          })();
        },
        onError: () => {
          void (async () => {
            await syncAndNotify(false);
            await Promise.all([refreshCart(), refreshPendingOrder()]);
            setError(
              "Pembayaran tidak dapat diproses saat ini. Anda dapat mencoba lagi atau kembali ke keranjang belanja."
            );
          })();
        },
        onClose: () => {
          void (async () => {
            const latest = await syncAndNotify(false);
            await Promise.all([refreshCart(), refreshPendingOrder()]);
            if (latest?.status === "PAID") {
              closeOverlay();
              router.push(`/orders/${encodeURIComponent(order.orderCode)}/success`);
              return;
            }
            setError("Jendela pembayaran ditutup sebelum transaksi selesai.");
          })();
        },
      });
      return;
    }
    if (order.payment?.redirectUrl) {
      window.open(order.payment.redirectUrl, "_blank", "noopener,noreferrer");
    }
  };

  const handlePayLater = () => {
    closeOverlay();
    router.push(`/orders/${encodeURIComponent(order.orderCode)}?state=pending`);
  };

  const handleBackToCart = async () => {
    await refreshCart();
    closeOverlay();
    openOverlay("OV01");
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeOverlay}
      title="PEMBAYARAN PESANAN"
      subtitle={`Pesanan #${order.orderCode}`}
      maxWidthClass="max-w-md"
    >
      <div className="flex flex-col gap-4">
        <div className="border border-[var(--color-border-strong)] bg-[var(--color-nav-bg)] p-4 text-[var(--color-inverse)]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs uppercase text-[#D4D4D4]">TOTAL TAGIHAN</span>
            <span className="font-mono text-xs uppercase text-[#D4D4D4]">
              {order.promoApplied ? "BATAS 15 MENIT" : "BATAS 30 MENIT"}
            </span>
          </div>
          <p className="mt-1.5 text-xl font-bold tabular-nums">{formatIDR(order.totalAmount)}</p>
        </div>

        {(USE_MOCK || !HAS_REAL_CLIENT_KEY) && (
          <div className="flex flex-col gap-2">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink-muted)]">
              PILIH METODE PEMBAYARAN
            </p>
            {[
              { id: "QRIS" as const, label: "QRIS (ShopeePay / DANA / OVO / BCA)", icon: Smartphone },
              { id: "VA_BCA" as const, label: "BCA Virtual Account", icon: CreditCard },
              { id: "VA_MANDIRI" as const, label: "Mandiri / BNI Virtual Account", icon: CreditCard },
              { id: "GOPAY" as const, label: "GoPay / ShopeePay Direct", icon: Wallet },
            ].map((opt) => {
              const Icon = opt.icon;
              const selected = channel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChannel(opt.id)}
                  className={`flex h-11 items-center justify-between border px-3.5 text-left text-sm transition-colors cursor-pointer ${
                    selected
                      ? "border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] font-semibold text-[var(--color-ink)]"
                      : "border-[var(--color-hairline)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)] hover:border-[var(--color-border-strong)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span>{opt.label}</span>
                  </span>
                  <span className="font-mono text-xs">{selected ? "DIPILIH" : ""}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-2 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] px-3 py-2 text-xs text-[var(--color-ink-secondary)]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--color-success-fg)]" strokeWidth={1.5} />
          <span>
            {USE_MOCK
              ? "Mode simulasi aktif — klik Simulasi Bayar Lunas untuk menyelesaikan transaksi."
              : HAS_REAL_CLIENT_KEY
                ? "Koneksi pembayaran terenkripsi — status pesanan otomatis diperbarui setelah pembayaran selesai."
                : "Mode pengembangan lokal — konfirmasi untuk menandai pesanan telah dibayar."}
          </span>
        </div>

        {error ? (
          <div className="flex flex-col gap-2 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-3">
            <p role="alert" className="text-xs font-medium text-[var(--color-danger-fg)]">
              {error}
            </p>
            <div className="flex flex-wrap gap-2">
              {!USE_MOCK && HAS_REAL_CLIENT_KEY ? (
                <Button
                  type="button"
                  size="compact"
                  variant="secondary"
                  onClick={handleMidtransSnapPay}
                >
                  COBA BAYAR LAGI
                </Button>
              ) : null}
              <Button
                type="button"
                size="compact"
                variant="outline"
                onClick={() => void handleBackToCart()}
              >
                KEMBALI KE KERANJANG
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          {!USE_MOCK && HAS_REAL_CLIENT_KEY ? (
            <Button
              type="button"
              variant="primary"
              fullWidth
              disabled={!snapScriptReady && !order.payment?.redirectUrl}
              onClick={handleMidtransSnapPay}
            >
              BAYAR SEKARANG
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              fullWidth
              isLoading={isPaying}
              onClick={() => void handleSandboxPay()}
            >
              {USE_MOCK
                ? `SIMULASI BAYAR LUNAS (${channel})`
                : "KONFIRMASI BAYAR LUNAS"}
            </Button>
          )}

          <Button type="button" variant="outline" fullWidth onClick={handlePayLater} disabled={isPaying}>
            BAYAR NANTI (LIHAT DETAIL PESANAN)
          </Button>
        </div>
      </div>
    </Modal>
  );
}
