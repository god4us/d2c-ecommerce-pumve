"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Search, X } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { CartLineItem } from "@/components/cart/CartLineItem";
import { OrderSummaryPanel } from "@/components/cart/OrderSummaryPanel";
import { AddressFormModal } from "@/components/overlays/AddressFormModal";
import { AdminDropDrawer } from "@/components/overlays/AdminDropDrawer";
import { AdminOrderResiModal } from "@/components/overlays/AdminOrderResiModal";
import { AdminProductDrawer } from "@/components/overlays/AdminProductDrawer";
import { CancelOrderModal } from "@/components/overlays/CancelOrderModal";
import { CheckoutConflictModal } from "@/components/overlays/CheckoutConflictModal";
import { MidtransSnapModal } from "@/components/overlays/MidtransSnapModal";
import { SizeChartModal } from "@/components/overlays/SizeChartModal";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { formatIDR } from "@/lib/format";
import { buildWhatsAppCsUrl } from "@/lib/whatsapp";
import { catalogService } from "@/services/catalogService";
import type { Product } from "@/types/catalog";

export function GlobalOverlays() {
  const router = useRouter();
  const { activeOverlay, closeOverlay, openOverlay } = useOverlay();
  const { isAuthenticated, isAdmin, user, syncAdjustments, clearSyncAdjustments } = useAuth();
  const { cart, isUpdating, updateItem, removeItem } = useCart();

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [cartError, setCartError] = useState("");
  const [toastMessage, setToastMessage] = useState("");

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ message?: string }>;
      const msg = custom.detail?.message;
      if (msg) {
        setToastMessage(msg);
      }
    };
    window.addEventListener("pumve:toast", handler);
    return () => window.removeEventListener("pumve:toast", handler);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(""), 5000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleClose = () => {
    setCartError("");
    closeOverlay();
  };

  useEffect(() => {
    if (activeOverlay !== "OV10") return;
    let active = true;
    const timer = setTimeout(() => {
      void catalogService
        .getProducts({ q: searchQuery, limit: 4 })
        .then((res) => {
          if (active) setSearchResults(res.items);
        })
        .catch(() => {
          if (active) setSearchResults([]);
        });
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activeOverlay, searchQuery]);

  const handleUpdateCartQty = async (id: string, qty: number) => {
    setCartError("");
    try {
      await updateItem(id, qty);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : "Gagal memperbarui jumlah item.");
    }
  };

  const handleRemoveCartItem = async (id: string) => {
    setCartError("");
    try {
      await removeItem(id);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : "Gagal menghapus item.");
    }
  };

  return (
    <>
      {/* OV01 — Shopping Bag Slide-Over Drawer */}
      <SlideOverDrawer
        isOpen={activeOverlay === "OV01"}
        onClose={handleClose}
        title={`KERANJANG BELANJA (${cart.totalItems})`}
        subtitle="Stok diperbarui otomatis sesuai ketersediaan gudang."
        footer={
          <div className="flex flex-col gap-3">
            <OrderSummaryPanel
              subtotalAmount={cart.subtotalAmount}
              discountAmount={cart.estimatedDropDiscount}
              totalWeightGram={cart.totalWeightGram}
            />
            {cart.items.length > 0 ? (
              <Link
                href={isAuthenticated ? "/checkout" : "/login?next=/checkout"}
                onClick={closeOverlay}
              >
                <Button variant="primary" fullWidth>
                  LANJUT KE CHECKOUT
                </Button>
              </Link>
            ) : (
              <Link href="/catalog" onClick={closeOverlay}>
                <Button variant="outline" fullWidth>
                  JELAJAHI KOLEKSI
                </Button>
              </Link>
            )}
          </div>
        }
      >
        {syncAdjustments.length > 0 ? (
          <div className="mb-4 border border-[var(--color-info-fg)]/30 bg-[var(--color-info-bg)] p-3 text-xs text-[var(--color-info-fg)]">
            <div className="flex items-start justify-between gap-2">
              <ul className="list-disc space-y-1 pl-4">
                {syncAdjustments.map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={clearSyncAdjustments}
                className="shrink-0 font-mono text-xs underline cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        ) : null}

        {cartError ? (
          <div
            role="alert"
            className="mb-4 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] p-3 text-xs font-medium text-[var(--color-danger-fg)]"
          >
            {cartError}
          </div>
        ) : null}

        {cart.items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Keranjang belanja Anda masih kosong.
            </p>
            <p className="mt-1.5 text-xs text-[var(--color-ink-muted)]">
              Tambahkan koleksi Chapter 01 atau artikel First-Drop untuk memulai checkout.
            </p>
          </div>
        ) : (
          <div className="flex flex-col">
            {cart.items.map((item) => (
              <CartLineItem
                key={item.id}
                item={item}
                disabled={isUpdating}
                onUpdateQty={(id, qty) => void handleUpdateCartQty(id, qty)}
                onRemove={(id) => void handleRemoveCartItem(id)}
              />
            ))}
          </div>
        )}
      </SlideOverDrawer>

      {/* OV03 — Product Size Chart Modal */}
      <SizeChartModal />

      {/* OV04 — Address Form Modal */}
      <AddressFormModal />

      {/* OV05 — Self-Cancel Order Confirmation Dialog */}
      <CancelOrderModal />

      {/* OV06 — Payment Gateway Modal */}
      <MidtransSnapModal />

      {/* OV07 — Checkout Availability / Quota Notice Modal */}
      <CheckoutConflictModal />

      {/* OV08 — Admin Product & Variant Drawer */}
      <AdminProductDrawer />

      {/* OV09 — Admin Order Status & Input Resi Modal */}
      <AdminOrderResiModal />

      {/* OV13 — Admin Create / Edit Drop Campaign Drawer */}
      <AdminDropDrawer />

      {/* OV10 — Global Search Modal */}
      <Modal
        isOpen={activeOverlay === "OV10"}
        onClose={closeOverlay}
        title="PENCARIAN KATALOG PUMVE"
        maxWidthClass="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            closeOverlay();
            router.push(`/catalog${searchQuery ? `?q=${encodeURIComponent(searchQuery)}` : ""}`);
          }}
          className="flex flex-col gap-4"
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-ink-muted)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama artikel atau kategori produk..."
              className="h-11 w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] pl-10 pr-4 text-sm text-[var(--color-ink)] focus:border-[var(--color-border-strong)] focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-2">
            <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)] tabular-nums">
              HASIL CEPAT ({searchResults.length})
            </p>
            {searchResults.length === 0 ? (
              <p className="border border-[var(--color-hairline)] p-4 text-xs text-[var(--color-ink-muted)]">
                Tidak ada artikel cocok untuk kata kunci &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              searchResults.map((p) => (
                <Link
                  key={p.id}
                  href={`/products/${encodeURIComponent(p.slug)}`}
                  onClick={closeOverlay}
                  className="flex items-center justify-between gap-3 border border-[var(--color-hairline)] p-3 hover:border-[var(--color-border-strong)]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--color-ink)]">
                      {p.name}
                    </p>
                    <p className="font-mono text-xs text-[var(--color-ink-muted)]">
                      {p.categoryName} • {p.gender}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-[var(--color-ink)] tabular-nums">
                    {formatIDR(p.basePrice)}
                  </span>
                </Link>
              ))
            )}
          </div>

          <Button type="submit" variant="primary" fullWidth>
            LIHAT SEMUA DI KATALOG
          </Button>
        </form>
      </Modal>

      {/* OV11 — Mobile Navigation Drawer */}
      <SlideOverDrawer
        isOpen={activeOverlay === "OV11"}
        onClose={closeOverlay}
        side="left"
        widthClass="w-[310px]"
        title="NAVIGASI PUMVE"
        footer={
          <p className="font-mono text-xs text-[var(--color-ink-muted)]">
            © 2026 PUMVE OFFICIAL D2C
          </p>
        }
      >
        <div className="flex flex-col gap-2">
          <div className="mb-2 pb-2">
            <BrandLogo variant="wordmark" placement="navbar" />
          </div>
          {[
            { label: "Beranda (Home)", href: "/" },
            { label: "First Drop", href: "/drops" },
            { label: "Katalog Produk", href: "/catalog" },
            { label: "Editorial Lookbook", href: "/lookbook" },
            ...(isAdmin
              ? []
              : [
                  {
                    label: isAuthenticated
                      ? `Akun (${user?.fullName.split(" ")[0]})`
                      : "Masuk / Daftar",
                    href: isAuthenticated ? "/account" : "/login",
                  },
                ]),
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={closeOverlay}
              className="flex h-11 items-center justify-between border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3.5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-border-strong)]"
            >
              <span>{item.label}</span>
              <ArrowRight className="h-4 w-4 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
            </Link>
          ))}

          {isAdmin ? (
            <div className="mt-2 border-t border-[var(--color-hairline)] pt-3 flex flex-col gap-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                PANEL ADMIN PUMVE
              </p>
              {[
                { label: "Hero Beranda", href: "/admin/hero" },
                { label: "Produk & Kategori", href: "/admin/products" },
                { label: "First-Drop Campaign", href: "/admin/drops" },
                { label: "Lookbook / Blog", href: "/admin/lookbook" },
                { label: "Pelanggan", href: "/admin/users" },
                { label: "Pesanan & Resi", href: "/admin/orders" },
              ].map((adm) => (
                <Link
                  key={adm.href}
                  href={adm.href}
                  onClick={closeOverlay}
                  className="flex h-10 items-center justify-between border border-[var(--color-border-strong)] bg-[var(--color-nav-bg)] px-3.5 font-mono text-xs font-semibold uppercase text-[var(--color-inverse)]"
                >
                  <span>{adm.label}</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Link>
              ))}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => openOverlay("OV12")}
            className="flex h-11 items-center justify-between border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3.5 text-sm font-medium text-[var(--color-ink)] hover:border-[var(--color-border-strong)] cursor-pointer"
          >
            <span>Shipping &amp; CS WhatsApp</span>
            <ArrowRight className="h-4 w-4 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
          </button>
        </div>
      </SlideOverDrawer>

      {/* OV12 — Shipping, Returns & WhatsApp CS Info Modal */}
      <Modal
        isOpen={activeOverlay === "OV12"}
        onClose={closeOverlay}
        title="PENGIRIMAN, RETUR & CS WHATSAPP"
        maxWidthClass="max-w-md"
      >
        <div className="flex flex-col gap-4 text-sm text-[var(--color-ink-secondary)]">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Pengiriman ke seluruh Indonesia melalui kurir resmi (JNE, SiCepat, J&amp;T, Anteraja).
              Estimasi ongkos kirim dihitung otomatis saat checkout.
            </li>
            <li>
              Retur cacat produksi atau salah ukuran dilayani maksimal 3×24 jam sejak paket diterima
              dengan video unboxing.
            </li>
            <li>
              Bantuan cepat tersedia langsung melalui WhatsApp Business resmi PUMVE.
            </li>
          </ul>

          <div className="border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-3.5">
            <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
              CS WHATSAPP RESMI PUMVE:
            </p>
            <p className="mt-1 text-xs text-[var(--color-ink)]">
              &ldquo;Halo PUMVE, saya butuh bantuan terkait produk/pengiriman.&rdquo;
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <a
              href={buildWhatsAppCsUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1"
            >
              <Button variant="primary" fullWidth>
                CHAT WHATSAPP CS
              </Button>
            </a>
            <Button variant="outline" onClick={closeOverlay} className="sm:w-32">
              TUTUP
            </Button>
          </div>
        </div>
      </Modal>

      {toastMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex max-w-sm items-start gap-2.5 border border-[var(--color-border-strong)] bg-[var(--color-ink)] px-4 py-3 text-xs text-[var(--color-inverse)] shadow-lg"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span className="flex-1 leading-relaxed">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage("")}
            aria-label="Tutup notifikasi"
            className="text-[#D4D4D4] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      ) : null}
    </>
  );
}
