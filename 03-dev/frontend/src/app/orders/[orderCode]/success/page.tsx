"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Check, CheckCircle2, Clock, Copy, Mail, RefreshCw, XCircle } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { OrderStatusBadge } from "@/components/order/OrderStatusBadge";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { formatIDR } from "@/lib/format";
import { orderService } from "@/services/orderService";
import { ApiError } from "@/types/api";
import type { Order } from "@/types/order";

export default function OrderSuccessPage() {
  const router = useRouter();
  const params = useParams<{ orderCode: string }>();
  const orderCode = typeof params?.orderCode === "string" ? params.orderCode : "";

  const { isAuthenticated, isAdmin, isLoading: authLoading } = useAuth();
  const { refreshPendingOrder } = useCart();
  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);

  const isConfirmedPaid = (status?: string) =>
    status === "PAID" || status === "PACKED" || status === "SHIPPED" || status === "DELIVERED";

  const syncOnce = useCallback(async (): Promise<Order | null> => {
    if (!orderCode) return null;
    const updated = await orderService.syncPaymentStatus(orderCode);
    await refreshPendingOrder();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("pumve:order-updated", { detail: updated }));
    }
    return updated;
  }, [orderCode, refreshPendingOrder]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent(`/orders/${orderCode}/success`)}`);
      return;
    }
    if (isAdmin) {
      router.replace("/admin/orders");
    }
  }, [authLoading, isAuthenticated, isAdmin, orderCode, router]);

  useEffect(() => {
    if (!isAuthenticated || isAdmin || !orderCode) return;
    let active = true;
    const loadAndAutoVerify = async () => {
      setIsLoading(true);
      setSyncError("");
      try {
        const initial = await orderService.getOrderByCode(orderCode);
        if (!active) return;
        setOrder(initial);
        setIsLoading(false);

        if (initial.status === "PENDING_PAYMENT") {
          setIsVerifying(true);
          try {
            let latest = initial;
            for (let attempt = 0; attempt < 2; attempt++) {
              if (!active) return;
              if (attempt > 0) {
                await new Promise((resolve) => setTimeout(resolve, 1500));
                if (!active) return;
              }
              try {
                const synced = await syncOnce();
                if (!active) return;
                if (synced) {
                  latest = synced;
                  setOrder(synced);
                  if (synced.status !== "PENDING_PAYMENT") {
                    break;
                  }
                }
              } catch {
                // Tetap lanjutkan percobaan atau tampilkan status terakhir
              }
            }
            if (active && latest.status !== "PENDING_PAYMENT") {
              await refreshPendingOrder();
            }
          } finally {
            if (active) setIsVerifying(false);
          }
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 403) {
          router.replace("/forbidden");
          return;
        }
        setNotFound(true);
        setIsLoading(false);
      }
    };

    const t = setTimeout(() => {
      void loadAndAutoVerify();
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [isAdmin, isAuthenticated, orderCode, refreshPendingOrder, router, syncOnce]);

  const handleManualVerify = async () => {
    setIsVerifying(true);
    setSyncError("");
    try {
      const latest = await syncOnce();
      if (latest) {
        setOrder(latest);
      }
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : "Gagal memeriksa status pembayaran. Silakan coba lagi."
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCopy = async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.orderCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const paid = isConfirmedPaid(order?.status);
  const cancelled = order?.status === "CANCELLED";

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/orders" />

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-12">
        {isLoading ? (
          <div className="h-72 animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]" />
        ) : notFound || !order ? (
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-8 text-center">
            <h1 className="font-display-section text-[var(--color-ink)]">PESANAN TIDAK DITEMUKAN</h1>
            <Link href="/account" className="mt-5 inline-block">
              <Button variant="primary">KE RIWAYAT PESANAN</Button>
            </Link>
          </div>
        ) : (
          <div className="border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-6 md:p-8">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--color-hairline)] pb-5">
              {paid ? (
                <div className="flex items-center gap-2.5 text-[var(--color-success-fg)]">
                  <CheckCircle2 className="h-6 w-6" strokeWidth={1.5} />
                  <span className="font-mono text-xs font-semibold uppercase tracking-[0.06em]">
                    PEMBAYARAN TERKONFIRMASI
                  </span>
                </div>
              ) : cancelled ? (
                <div className="flex items-center gap-2.5 text-[var(--color-danger-fg)]">
                  <XCircle className="h-6 w-6" strokeWidth={1.5} />
                  <span className="font-mono text-xs font-semibold uppercase tracking-[0.06em]">
                    PESANAN DIBATALKAN
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 text-[var(--color-ink)]">
                  {isVerifying ? (
                    <RefreshCw className="h-5 w-5 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Clock className="h-5 w-5" strokeWidth={1.5} />
                  )}
                  <span className="font-mono text-xs font-semibold uppercase tracking-[0.06em]">
                    MEMVERIFIKASI PEMBAYARAN...
                  </span>
                </div>
              )}
              <OrderStatusBadge status={order.status} />
            </div>

            {paid ? (
              <>
                <h1 className="font-display-section mt-5 text-[var(--color-ink)]">
                  TERIMA KASIH ATAS PESANAN ANDA
                </h1>
                <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
                  Pesanan Anda telah lunas dan sedang dipersiapkan oleh studio PUMVE untuk proses
                  pengemasan serta pengiriman.
                </p>
              </>
            ) : cancelled ? (
              <>
                <h1 className="font-display-section mt-5 text-[var(--color-ink)]">
                  PESANAN DIBATALKAN
                </h1>
                <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
                  Pesanan ini telah dibatalkan. Barang yang masih tersedia otomatis dikembalikan ke
                  keranjang belanja Anda.
                </p>
              </>
            ) : (
              <>
                <h1 className="font-display-section mt-5 text-[var(--color-ink)]">
                  {isVerifying ? "MEMVERIFIKASI PEMBAYARAN" : "MENUNGGU KONFIRMASI PEMBAYARAN"}
                </h1>
                <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
                  {isVerifying
                    ? "Sistem sedang memastikan status pelunasan transaksi Anda. Mohon tunggu sebentar..."
                    : "Pembayaran masih menunggu konfirmasi akhir. Tekan tombol di bawah untuk memeriksa pembaruan status."}
                </p>
              </>
            )}

            <div className="mt-6 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-xs text-[var(--color-ink-muted)]">NOMOR PESANAN</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[var(--color-ink)] tabular-nums">
                    {order.orderCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-[var(--color-control-border)] bg-[var(--color-surface)] px-3 text-xs font-semibold cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--color-success-fg)]" strokeWidth={1.5} />
                      <span>TERSALIN</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>SALIN</span>
                    </>
                  )}
                </button>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--color-hairline)] pt-3 text-sm">
                <span className="text-[var(--color-ink-secondary)]">
                  {paid ? "Total Dibayar" : "Total Tagihan"}
                </span>
                <span className="text-base font-bold text-[var(--color-ink)] tabular-nums">
                  {formatIDR(order.totalAmount)}
                </span>
              </div>
            </div>

            {paid ? (
              <div className="mt-4 flex items-start gap-2.5 border border-[var(--color-hairline)] p-3.5 text-xs text-[var(--color-ink-secondary)]">
                <Mail className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>
                  Konfirmasi pelunasan beserta rincian faktur telah dikirimkan ke{" "}
                  <strong className="text-[var(--color-ink)]">{order.customerEmail}</strong>.
                </span>
              </div>
            ) : null}

            {syncError ? (
              <p role="alert" className="mt-4 text-xs font-medium text-[var(--color-danger-fg)]">
                {syncError}
              </p>
            ) : null}

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              {!paid && !cancelled ? (
                <Button
                  type="button"
                  variant="primary"
                  fullWidth
                  isLoading={isVerifying}
                  onClick={() => void handleManualVerify()}
                  className="flex-1"
                >
                  CEK STATUS PEMBAYARAN
                </Button>
              ) : null}
              <Link href={`/orders/${encodeURIComponent(order.orderCode)}`} className="flex-1">
                <Button variant={paid || cancelled ? "primary" : "outline"} fullWidth>
                  LIHAT DETAIL PESANAN
                </Button>
              </Link>
              <Link href="/catalog" className="flex-1">
                <Button variant="outline" fullWidth>
                  LANJUT BELANJA
                </Button>
              </Link>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
