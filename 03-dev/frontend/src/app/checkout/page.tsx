"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, MapPin, Plus, RefreshCw, Truck } from "lucide-react";
import { OrderSummaryPanel } from "@/components/cart/OrderSummaryPanel";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { StickyMobileBar } from "@/components/layout/StickyMobileBar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatIDR } from "@/lib/format";
import { generateIdempotencyKey } from "@/lib/idempotency";
import {
  getMockEdgeCaseFlags,
  setMockEdgeCaseFlags,
  type MockEdgeCaseFlags,
} from "@/mocks/mockStore";
import { addressService } from "@/services/addressService";
import { orderService } from "@/services/orderService";
import { shippingService } from "@/services/shippingService";
import type { UserAddress } from "@/types/address";
import { ApiError } from "@/types/api";
import type { ShippingRate } from "@/types/order";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

export default function CheckoutPage() {
  const router = useRouter();
  const { isAuthenticated, isAdmin, isLoading: authLoading } = useAuth();
  const { cart, isLoading: cartLoading, refreshCart, refreshPendingOrder } = useCart();
  const { openOverlay } = useOverlay();

  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [rates, setRates] = useState<ShippingRate[]>([]);
  const [selectedCourierKey, setSelectedCourierKey] = useState<string>("");

  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
  const [isLoadingRates, setIsLoadingRates] = useState(false);
  const [ratesError, setRatesError] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [idempotencyKey] = useState(() => generateIdempotencyKey());

  const [edgeOpen, setEdgeOpen] = useState(false);
  const [flags, setFlags] = useState<MockEdgeCaseFlags>({
    simulateQuotaConflict: false,
    simulateStockConflict: false,
    simulateBiteship502: false,
  });

  // Auth Guard
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent("/checkout")}`);
      return;
    }
    if (isAdmin) {
      router.replace("/admin/orders");
    }
  }, [authLoading, isAuthenticated, isAdmin, router]);

  useEffect(() => {
    if (!USE_MOCK) return;
    const t = setTimeout(() => {
      setFlags(getMockEdgeCaseFlags());
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const loadAddresses = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoadingAddresses(true);
    try {
      const list = await addressService.listAddresses();
      setAddresses(list);
      const primary = list.find((a) => a.isPrimary) ?? list[0];
      if (primary) {
        setSelectedAddressId((prev) =>
          prev && list.some((a) => a.id === prev) ? prev : primary.id
        );
      } else {
        setSelectedAddressId("");
      }
    } catch {
      setAddresses([]);
    } finally {
      setIsLoadingAddresses(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAddresses();
    }, 0);
    return () => clearTimeout(t);
  }, [loadAddresses]);

  useEffect(() => {
    const onSaved = (e: Event) => {
      const saved = (e as CustomEvent<UserAddress>).detail;
      void loadAddresses().then(() => {
        if (saved?.id) setSelectedAddressId(saved.id);
      });
    };
    window.addEventListener("pumve:address-saved", onSaved);
    return () => window.removeEventListener("pumve:address-saved", onSaved);
  }, [loadAddresses]);

  const loadRates = useCallback(async (addressId: string) => {
    if (!addressId) {
      setRates([]);
      setSelectedCourierKey("");
      return;
    }
    setIsLoadingRates(true);
    setRatesError("");
    try {
      const res = await shippingService.getRates(addressId);
      setRates(res);
      if (res.length > 0) {
        setSelectedCourierKey((prev) =>
          prev && res.some((r) => `${r.courierCompany}:${r.courierService}` === prev)
            ? prev
            : `${res[0].courierCompany}:${res[0].courierService}`
        );
      }
    } catch (err) {
      setRates([]);
      setSelectedCourierKey("");
      setRatesError(
        err instanceof Error
          ? err.message
          : "502: Layanan ongkir Biteship sedang timeout. Silakan coba lagi."
      );
    } finally {
      setIsLoadingRates(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedAddressId || cart.items.length === 0) return;
    const t = setTimeout(() => {
      void loadRates(selectedAddressId);
    }, 0);
    return () => clearTimeout(t);
  }, [selectedAddressId, cart.items.length, loadRates]);

  const selectedRate =
    rates.find((r) => `${r.courierCompany}:${r.courierService}` === selectedCourierKey) ?? null;

  const submitOrder = async (continueNormalPrice = false) => {
    if (!selectedAddressId || !selectedRate) {
      setCheckoutError("Pilih alamat pengiriman dan layanan kurir Biteship terlebih dahulu.");
      return;
    }
    setCheckoutError("");
    setIsSubmitting(true);

    try {
      const res = await orderService.createOrder(
        {
          addressId: selectedAddressId,
          courierCompany: selectedRate.courierCompany,
          courierService: selectedRate.courierService,
          continueNormalPrice,
        },
        continueNormalPrice ? generateIdempotencyKey() : idempotencyKey
      );
      await Promise.all([refreshCart(), refreshPendingOrder()]);
      openOverlay("OV06", { order: res.order });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        openOverlay("OV07", {
          errorCode: err.errorCode || "DROP_QUOTA_EXHAUSTED",
          message: err.message,
          onContinueNormalPrice:
            err.errorCode === "DROP_QUOTA_EXHAUSTED"
              ? () => {
                  if (USE_MOCK) {
                    setFlags(setMockEdgeCaseFlags({ simulateQuotaConflict: false }));
                  }
                  void submitOrder(true);
                }
              : undefined,
        });
      } else {
        setCheckoutError(err instanceof Error ? err.message : "Gagal membuat pesanan.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleFlag = (key: keyof MockEdgeCaseFlags) => {
    const next = setMockEdgeCaseFlags({ [key]: !flags[key] });
    setFlags(next);
    if (key === "simulateBiteship502" && selectedAddressId) {
      void loadRates(selectedAddressId);
    }
  };

  if (authLoading || !isAuthenticated || isAdmin || cartLoading) {
    return (
      <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
        <Navbar minimal rightLabel="Checkout" />
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 md:px-6">
          <div className="border-b border-[var(--color-hairline)] pb-4">
            <div className="h-3 w-40 animate-pulse bg-[var(--color-surface-muted)]" />
            <div className="mt-2 h-8 w-56 animate-pulse bg-[var(--color-surface-muted)]" />
          </div>
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="h-64 animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] lg:col-span-7" />
            <div className="h-64 animate-pulse border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] lg:col-span-5" />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)] pb-28 md:pb-0">
      <UnpaidOrderTopStrip />
      <Navbar minimal rightLabel="Checkout" />

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 md:px-6">
        <div className="border-b border-[var(--color-hairline)] pb-4">
          <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
            Ringkasan Pengiriman & Pembayaran
          </p>
          <h1 className="font-display-section mt-1 text-[var(--color-ink)]">Checkout</h1>
        </div>

        {cart.items.length === 0 ? (
          <div className="mt-8 border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
            <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
              KERANJANG KOSONG
            </p>
            <h2 className="mt-2 text-base font-semibold text-[var(--color-ink)]">
              Belum ada artikel di keranjang Anda untuk di-checkout.
            </h2>
            <Link href="/catalog" className="mt-5 inline-block">
              <Button variant="primary">JELAJAHI KATALOG</Button>
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left Column: Address + Biteship Shipping + Edge Case Mock Panel */}
            <div className="flex flex-col gap-6 lg:col-span-7">
              {/* Shipping Address */}
              <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-hairline)] pb-3">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[var(--color-ink)]" strokeWidth={1.5} />
                    <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]">
                      1. ALAMAT PENGIRIMAN BITESHIP
                    </h2>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="compact"
                    onClick={() => openOverlay("OV04")}
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>GANTI / TAMBAH ALAMAT</span>
                  </Button>
                </div>

                {isLoadingAddresses ? (
                  <div className="mt-4 h-24 animate-pulse bg-[var(--color-surface-muted)]" />
                ) : addresses.length === 0 ? (
                  <div className="mt-4 border border-dashed border-[var(--color-control-border)] p-5 text-center">
                    <p className="text-sm font-semibold text-[var(--color-ink)]">
                      Belum ada alamat pengiriman tersimpan.
                    </p>
                    <Button
                      type="button"
                      variant="primary"
                      size="compact"
                      onClick={() => openOverlay("OV04")}
                      className="mt-3"
                    >
                      + TAMBAH ALAMAT BITESHIP
                    </Button>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-col gap-2.5">
                    {addresses.map((addr) => {
                      const active = addr.id === selectedAddressId;
                      return (
                        <div
                          key={addr.id}
                          onClick={() => setSelectedAddressId(addr.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") setSelectedAddressId(addr.id);
                          }}
                          className={`border p-4 transition-colors cursor-pointer ${
                            active
                              ? "border-[var(--color-border-strong)] bg-[var(--color-surface-muted)]"
                              : "border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-border-strong)]"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-[var(--color-ink)]">
                                {addr.recipientName}
                              </span>
                              {addr.isPrimary ? (
                                <span className="rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-inverse)]">
                                  UTAMA
                                </span>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openOverlay("OV04", { address: addr });
                              }}
                              className="font-mono text-xs underline text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                            >
                              Ubah
                            </button>
                          </div>
                          <p className="mt-1 font-mono text-xs text-[var(--color-ink-secondary)]">
                            {addr.phone}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
                            {addr.addressDetail}, {addr.districtName}, {addr.cityName},{" "}
                            {addr.provinceName} {addr.postalCode}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Biteship Courier Selector */}
              <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--color-hairline)] pb-3">
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-[var(--color-ink)]" strokeWidth={1.5} />
                    <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]">
                      2. PILIH LAYANAN KURIR
                    </h2>
                  </div>
                  <span className="font-mono text-xs text-[var(--color-ink-muted)] tabular-nums">
                    Berat: {cart.totalWeightGram}g
                  </span>
                </div>

                {!selectedAddressId ? (
                  <p className="mt-4 text-xs text-[var(--color-ink-muted)]">
                    Tambahkan dan pilih alamat terlebih dahulu untuk menghitung tarif Biteship.
                  </p>
                ) : isLoadingRates ? (
                  <div className="mt-4 space-y-2">
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-14 animate-pulse bg-[var(--color-surface-muted)]"
                      />
                    ))}
                  </div>
                ) : ratesError ? (
                  <div
                    role="alert"
                    className="mt-4 flex flex-col items-start gap-3 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-4 text-xs text-[var(--color-danger-fg)]"
                  >
                    <p className="font-semibold">{ratesError}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="compact"
                      onClick={() => void loadRates(selectedAddressId)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                      COBA LAGI HITUNG ONGKIR
                    </Button>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-col gap-2.5">
                    {rates.map((rate) => {
                      const key = `${rate.courierCompany}:${rate.courierService}`;
                      const active = key === selectedCourierKey;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSelectedCourierKey(key)}
                          className={`flex items-center justify-between gap-4 border p-3.5 text-left transition-colors cursor-pointer ${
                            active
                              ? "border-[var(--color-border-strong)] bg-[var(--color-surface-muted)]"
                              : "border-[var(--color-hairline)] bg-[var(--color-surface)] hover:border-[var(--color-border-strong)]"
                          }`}
                        >
                          <div>
                            <p className="text-sm font-semibold text-[var(--color-ink)]">
                              {rate.serviceName}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-[var(--color-ink-muted)]">
                              Estimasi tiba: {rate.duration}
                            </p>
                          </div>
                          <span className="text-sm font-bold text-[var(--color-ink)] tabular-nums">
                            {formatIDR(rate.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Mock Edge Case Simulator */}
              {USE_MOCK ? (
                <section className="border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
                  <button
                    type="button"
                    onClick={() => setEdgeOpen((v) => !v)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-mono font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>SIMULASI EDGE CASE (MODE MOCK)</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${edgeOpen ? "rotate-180" : ""}`}
                      strokeWidth={1.5}
                    />
                  </button>
                  {edgeOpen ? (
                    <div className="border-t border-[var(--color-hairline)] px-4 py-3 flex flex-col gap-2.5 text-xs">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={flags.simulateBiteship502}
                          onChange={() => handleToggleFlag("simulateBiteship502")}
                          className="h-4 w-4 accent-[var(--color-ink)]"
                        />
                        <span>Simulasikan 502 Biteship Timeout saat tarik tarif kurir</span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={flags.simulateQuotaConflict}
                          onChange={() => handleToggleFlag("simulateQuotaConflict")}
                          className="h-4 w-4 accent-[var(--color-ink)]"
                        />
                        <span>Simulasikan 409 Kuota Promo 50% Penuh (memicu OV07)</span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={flags.simulateStockConflict}
                          onChange={() => handleToggleFlag("simulateStockConflict")}
                          className="h-4 w-4 accent-[var(--color-ink)]"
                        />
                        <span>Simulasikan 409 Stok SKU Habis (memicu OV07)</span>
                      </label>
                    </div>
                  ) : null}
                </section>
              ) : null}
            </div>

            {/* Right Column: Order Summary + Pay CTA */}
            <aside className="lg:col-span-5">
              <div className="lg:sticky lg:top-[84px] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5 md:p-6">
                <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]">
                  RINGKASAN PESANAN ({cart.totalItems} ITEM)
                </h2>

                <ul className="mt-4 divide-y divide-[var(--color-hairline)]">
                  {cart.items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--color-ink)]">
                          {item.productName}
                        </p>
                        <p className="mt-0.5 font-mono text-[var(--color-ink-muted)] tabular-nums">
                          Size {item.size} × {item.quantity}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-[var(--color-ink)] tabular-nums">
                        {formatIDR(item.unitPrice * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-2">
                  <OrderSummaryPanel
                    subtotalAmount={cart.subtotalAmount}
                    discountAmount={cart.estimatedDropDiscount}
                    shippingCost={selectedRate ? selectedRate.price : null}
                    totalWeightGram={cart.totalWeightGram}
                  />
                </div>

                {checkoutError ? (
                  <p
                    role="alert"
                    className="mt-4 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-3 text-xs font-medium text-[var(--color-danger-fg)]"
                  >
                    {checkoutError}
                  </p>
                ) : null}

                <Button
                  type="button"
                  variant="primary"
                  fullWidth
                  isLoading={isSubmitting}
                  disabled={!selectedAddressId || !selectedRate || isLoadingRates}
                  onClick={() => void submitOrder(false)}
                  className="mt-5 hidden md:inline-flex"
                >
                  BAYAR SEKARANG
                </Button>
              </div>
            </aside>
          </div>
        )}
      </main>

      {cart.items.length > 0 ? (
        <StickyMobileBar>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs text-[var(--color-ink-muted)]">TOTAL BAYAR</p>
              <p className="text-base font-bold text-[var(--color-ink)] tabular-nums">
                {formatIDR(
                  Math.max(
                    0,
                    cart.subtotalAmount - cart.estimatedDropDiscount + (selectedRate?.price ?? 0)
                  )
                )}
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              isLoading={isSubmitting}
              disabled={!selectedAddressId || !selectedRate || isLoadingRates}
              onClick={() => void submitOrder(false)}
            >
              BAYAR SEKARANG
            </Button>
          </div>
        </StickyMobileBar>
      ) : null}

      <Footer />
    </div>
  );
}
