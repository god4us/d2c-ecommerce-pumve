"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Check, Clock, Copy, MessageCircle } from "lucide-react";
import { OrderSummaryPanel } from "@/components/cart/OrderSummaryPanel";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { BiteshipTrackingStepper } from "@/components/order/BiteshipTrackingStepper";
import { OrderStatusBadge } from "@/components/order/OrderStatusBadge";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatCountdown, formatDateWIB, formatIDR } from "@/lib/format";
import { buildWhatsAppCsUrl } from "@/lib/whatsapp";
import { orderService } from "@/services/orderService";
import { ApiError } from "@/types/api";
import type { Order, OrderTracking } from "@/types/order";

export default function OrderDetailPage() {
  const router = useRouter();
  const params = useParams<{ orderCode: string }>();
  const orderCode = typeof params?.orderCode === "string" ? params.orderCode : "";

  const { isAuthenticated, isAdmin, isLoading: authLoading } = useAuth();
  const { refreshPendingOrder } = useCart();
  const { openOverlay } = useOverlay();

  const [order, setOrder] = useState<Order | null>(null);
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);
  const [remainingMs, setRemainingMs] = useState(0);
  const [isSyncingPayment, setIsSyncingPayment] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent(`/orders/${orderCode}`)}`);
      return;
    }
    if (isAdmin) {
      router.replace("/admin/orders");
    }
  }, [authLoading, isAuthenticated, isAdmin, orderCode, router]);

  const loadOrder = useCallback(async () => {
    if (!isAuthenticated || isAdmin || !orderCode) return;
    setIsLoading(true);
    setNotFound(false);
    try {
      const ord = await orderService.getOrderByCode(orderCode);
      setOrder(ord);
      if (ord.status === "SHIPPED" || ord.status === "DELIVERED") {
        const trk = await orderService.getTracking(orderCode);
        setTracking(trk);
      } else {
        setTracking(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        router.replace("/forbidden");
        return;
      }
      setNotFound(true);
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, isAuthenticated, orderCode, router]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadOrder();
    }, 0);
    return () => clearTimeout(t);
  }, [loadOrder]);

  useEffect(() => {
    const onUpdated = (e: Event) => {
      const updated = (e as CustomEvent<Order>).detail;
      if (updated?.orderCode === orderCode) {
        setOrder(updated);
      }
    };
    window.addEventListener("pumve:order-updated", onUpdated);
    return () => window.removeEventListener("pumve:order-updated", onUpdated);
  }, [orderCode]);

  useEffect(() => {
    if (!order?.expiresAt || order.status !== "PENDING_PAYMENT") return;
    const target = new Date(order.expiresAt).getTime();
    const tick = () => setRemainingMs(Math.max(0, target - Date.now()));
    const init = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(init);
      clearInterval(timer);
    };
  }, [order?.expiresAt, order?.status]);

  const handleCopyCode = async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.orderCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleSyncPayment = async () => {
    if (!order) return;
    setIsSyncingPayment(true);
    try {
      const updated = await orderService.syncPaymentStatus(order.orderCode);
      setOrder(updated);
      await refreshPendingOrder();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("pumve:order-updated", { detail: updated }));
      }
      if (updated.status === "PAID") {
        router.push(`/orders/${encodeURIComponent(order.orderCode)}/success`);
      }
    } finally {
      setIsSyncingPayment(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/account" />

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 md:px-6">
        <div className="mb-5">
          <Link
            href="/account"
            className="font-mono text-xs uppercase text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
          >
            ← KEMBALI KE RIWAYAT PESANAN
          </Link>
        </div>

        {isLoading ? (
          <div className="h-80 animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]" />
        ) : notFound || !order ? (
          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
            <p className="font-mono text-xs uppercase text-[var(--color-danger-fg)]">404</p>
            <h1 className="font-display-section mt-2 text-[var(--color-ink)]">
              PESANAN TIDAK DITEMUKAN
            </h1>
            <Link href="/account" className="mt-5 inline-block">
              <Button variant="primary">KEMBALI KE AKUN</Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="flex flex-col gap-6 lg:col-span-8">
              {/* Order Header */}
              <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="font-mono text-base font-bold text-[var(--color-ink)] tabular-nums md:text-lg">
                      #{order.orderCode}
                    </h1>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[var(--color-control-border)] px-2.5 font-mono text-xs cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--color-success-fg)]" />
                          <span>TERSALIN</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>SALIN</span>
                        </>
                      )}
                    </button>
                  </div>
                  <OrderStatusBadge status={order.status} />
                </div>
                <p className="mt-2 font-mono text-xs text-[var(--color-ink-muted)]">
                  Dibuat pada {formatDateWIB(order.createdAt)} • Kurir:{" "}
                  {order.courierCompany.toUpperCase()} ({order.courierService.toUpperCase()})
                </p>
              </section>

              {/* PENDING_PAYMENT Countdown + Actions */}
              {order.status === "PENDING_PAYMENT" ? (
                <section className="border border-[var(--color-border-strong)] bg-[var(--color-nav-bg)] p-5 text-[var(--color-inverse)]">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="flex items-center gap-2 font-mono text-xs uppercase text-[#D4D4D4]">
                        <Clock className="h-4 w-4" strokeWidth={1.5} />
                        <span>
                          BATAS WAKTU PEMBAYARAN (
                          {order.promoApplied ? "15 MENIT FIRST-DROP" : "30 MENIT REGULER"})
                        </span>
                      </p>
                      <p className="font-metric-mono mt-2 tabular-nums">
                        {formatCountdown(remainingMs).shortFormatted}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2.5">
                      <Button
                        type="button"
                        variant="secondary"
                        className="bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                        onClick={() =>
                          openOverlay("OV06", {
                            order,
                            onPaid: (paid: Order) => setOrder(paid),
                          })
                        }
                      >
                        LANJUTKAN PEMBAYARAN (MIDTRANS)
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        isLoading={isSyncingPayment}
                        className="border-[#525252] bg-transparent text-[#F4F2ED] hover:border-[#F4F2ED]"
                        onClick={() => void handleSyncPayment()}
                      >
                        CEK STATUS PEMBAYARAN
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        onClick={() =>
                          openOverlay("OV05", {
                            orderCode: order.orderCode,
                            promoApplied: order.promoApplied,
                            onCancelled: (cancelled: Order) => setOrder(cancelled),
                          })
                        }
                      >
                        BATALKAN PESANAN
                      </Button>
                    </div>
                  </div>
                </section>
              ) : null}

              {/* SHIPPED / DELIVERED Biteship Tracking */}
              {(order.status === "SHIPPED" || order.status === "DELIVERED") && tracking ? (
                <BiteshipTrackingStepper tracking={tracking} />
              ) : null}

              {/* Item Snapshots */}
              <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
                <h2 className="border-b border-[var(--color-hairline)] pb-3 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]">
                  ITEM PESANAN ({order.items.length})
                </h2>
                <ul className="divide-y divide-[var(--color-hairline)]">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex gap-4 py-4">
                      <div className="relative h-24 w-[72px] shrink-0 overflow-hidden border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
                        <Image
                          src={item.imageUrl}
                          alt={item.productName}
                          fill
                          sizes="72px"
                          className="object-cover"
                        />
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-1">
                        <div>
                          <Link
                            href={`/products/${encodeURIComponent(item.productSlug)}`}
                            className="text-sm font-semibold text-[var(--color-ink)] hover:underline"
                          >
                            {item.productName}
                          </Link>
                          <p className="mt-0.5 font-mono text-xs text-[var(--color-ink-muted)]">
                            Ukuran {item.size} • Kode Varian {item.skuCode}
                          </p>
                        </div>
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-mono text-[var(--color-ink-secondary)]">
                            {item.quantity} × {formatIDR(item.unitPrice)}
                          </span>
                          <span className="font-semibold text-[var(--color-ink)]">
                            {formatIDR(item.unitPrice * item.quantity - item.discountAmount)}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {/* Right Sidebar: Payment Breakdown + Address + CS WA */}
            <aside className="flex flex-col gap-5 lg:col-span-4">
              <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
                <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]">
                  RINCIAN PEMBAYARAN
                </h2>
                <div className="mt-3">
                  <OrderSummaryPanel
                    subtotalAmount={order.subtotalAmount}
                    discountAmount={order.discountAmount}
                    shippingCost={order.shippingCost}
                    promoApplied={order.promoApplied}
                  />
                </div>
              </section>

              <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5 text-xs">
                <h2 className="font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]">
                  ALAMAT PENGIRIMAN
                </h2>
                <p className="mt-3 font-semibold text-[var(--color-ink)]">
                  {order.shippingAddress.recipientName}
                </p>
                <p className="mt-0.5 font-mono text-[var(--color-ink-secondary)]">
                  {order.shippingAddress.phone}
                </p>
                <p className="mt-1.5 leading-relaxed text-[var(--color-ink-secondary)]">
                  {order.shippingAddress.addressDetail}, {order.shippingAddress.districtName},{" "}
                  {order.shippingAddress.cityName}, {order.shippingAddress.provinceName}{" "}
                  {order.shippingAddress.postalCode}
                </p>
              </section>

              <a
                href={buildWhatsAppCsUrl(order.orderCode)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button type="button" variant="outline" fullWidth>
                  <MessageCircle className="h-4 w-4" strokeWidth={1.5} />
                  <span>HUBUNGI CS VIA WHATSAPP</span>
                </Button>
              </a>
            </aside>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
