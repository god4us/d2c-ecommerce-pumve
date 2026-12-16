"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Menu, Search, ShoppingBag, User } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { useOverlay } from "@/contexts/OverlayContext";
import { catalogService } from "@/services/catalogService";

export interface NavbarProps {
  activePath?: string;
  minimal?: boolean;
  rightLabel?: string;
}

export function Navbar({ activePath = "", minimal = false, rightLabel }: NavbarProps) {
  const { isAuthenticated, isAdmin } = useAuth();
  const { cart, latestPendingOrder } = useCart();
  const { openOverlay } = useOverlay();
  const [dropStatus, setDropStatus] = useState<"LIVE" | "UPCOMING" | "ENDED" | null>(null);

  useEffect(() => {
    if (minimal) return;
    let active = true;
    void catalogService
      .getHome()
      .then((h) => {
        if (active) setDropStatus(h.activeDropSummary?.status ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [minimal]);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[var(--color-hairline)] bg-[var(--color-surface)]">
      {!minimal && isAdmin ? (
        <div className="w-full border-b border-[#262626] bg-[#0A0A0A] text-[#F4F2ED]">
          <div className="mx-auto flex min-h-[36px] w-full max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs md:px-6">
            <Link
              href="/admin/products"
              className="inline-flex items-center gap-1.5 font-mono font-semibold uppercase tracking-[0.04em] text-[#F4F2ED] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>KEMBALI KE ADMIN PANEL</span>
            </Link>
            <nav
              aria-label="Navigasi Cepat Admin"
              className="hidden sm:flex items-center gap-4 font-mono text-xs uppercase text-[#D4D4D4]"
            >
              <Link href="/admin/hero" className="hover:text-[#F4F2ED]">
                Hero Beranda
              </Link>
              <Link href="/admin/drops" className="hover:text-[#F4F2ED]">
                First-Drop Campaign
              </Link>
              <Link href="/admin/lookbook" className="hover:text-[#F4F2ED]">
                Lookbook
              </Link>
              <Link href="/admin/users" className="hover:text-[#F4F2ED]">
                Pelanggan
              </Link>
              <Link href="/admin/orders" className="hover:text-[#F4F2ED]">
                Pesanan
              </Link>
            </nav>
          </div>
        </div>
      ) : null}

      <div className="mx-auto flex h-[52px] md:h-[60px] w-full max-w-[1280px] items-center justify-between px-4 md:px-6">
        {/* Left: Mobile Menu + Brand Wordmark */}
        <div className="flex items-center gap-3">
          {!minimal ? (
            <button
              type="button"
              onClick={() => openOverlay("OV11")}
              aria-label="Buka menu navigasi"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] md:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" strokeWidth={1.5} />
            </button>
          ) : null}

          <Link
            href="/"
            aria-label="PUMVE Beranda"
            className="inline-flex items-center py-1"
          >
            <BrandLogo variant="wordmark" placement="navbar" />
          </Link>
        </div>

        {/* Center: Desktop Nav Links */}
        {!minimal ? (
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-8 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink)]"
          >
            <Link
              href="/drops"
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors ${
                activePath.startsWith("/drops")
                  ? "border-[var(--color-border-strong)]"
                  : "border-transparent hover:border-[var(--color-hairline)]"
              }`}
            >
              <span>FIRST DROP</span>
              {dropStatus === "LIVE" ? (
                <span className="font-mono text-xs text-[var(--color-danger-fg)]">• LIVE</span>
              ) : null}
            </Link>
            <Link
              href="/catalog"
              className={`py-1 border-b-2 transition-colors ${
                activePath.startsWith("/catalog") || activePath.startsWith("/products")
                  ? "border-[var(--color-border-strong)]"
                  : "border-transparent hover:border-[var(--color-hairline)]"
              }`}
            >
              KATALOG
            </Link>
            <Link
              href="/lookbook"
              className={`py-1 border-b-2 transition-colors ${
                activePath.startsWith("/lookbook")
                  ? "border-[var(--color-border-strong)]"
                  : "border-transparent hover:border-[var(--color-hairline)]"
              }`}
            >
              LOOKBOOK
            </Link>
          </nav>
        ) : rightLabel ? (
          <span className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
            {rightLabel}
          </span>
        ) : null}

        {/* Right: Search, Account, Bag */}
        {!minimal ? (
          <div className="flex items-center gap-2 md:gap-4">
            <button
              type="button"
              onClick={() => openOverlay("OV10")}
              aria-label="Cari produk"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] cursor-pointer"
            >
              <Search className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </button>

            {isAdmin ? (
              <Link
                href="/admin/products"
                className="inline-flex h-9 items-center rounded-[2px] border border-[var(--color-border-strong)] bg-[var(--color-ink)] px-3 font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-inverse)] hover:opacity-90"
              >
                ADMIN PANEL
              </Link>
            ) : (
              <>
                <Link
                  href={isAuthenticated ? "/account" : "/login"}
                  aria-label={isAuthenticated ? "Akun Saya" : "Masuk Akun"}
                  className="relative hidden md:inline-flex h-9 w-9 items-center justify-center rounded-[2px] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                >
                  <User className="h-[18px] w-[18px]" strokeWidth={1.5} />
                  {latestPendingOrder ? (
                    <span
                      aria-label="Ada tagihan belum dibayar"
                      className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--color-danger-fg)]"
                    />
                  ) : null}
                </Link>

                <button
                  type="button"
                  onClick={() => openOverlay("OV01")}
                  aria-label={`Buka keranjang (${cart.totalItems} item)`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[2px] px-2 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] tabular-nums cursor-pointer"
                >
                  <ShoppingBag className="h-[17px] w-[17px] md:hidden" strokeWidth={1.5} />
                  <span>BAG ({cart.totalItems})</span>
                </button>
              </>
            )}
          </div>
        ) : null}
      </div>
    </header>
  );
}
