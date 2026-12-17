"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  BookOpen,
  Boxes,
  ClipboardList,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  Menu,
  Settings,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { adminService } from "@/services/adminService";

export interface AdminShellProps {
  activeSection: "hero" | "products" | "drops" | "lookbook" | "orders" | "users" | "settings";
  children: ReactNode;
}

const NAV_ITEMS = [
  { key: "hero" as const, label: "Hero Beranda", href: "/admin/hero", icon: ImageIcon },
  { key: "products" as const, label: "Produk & Kategori", href: "/admin/products", icon: Boxes },
  { key: "drops" as const, label: "First-Drop Campaign", href: "/admin/drops", icon: Flame },
  { key: "lookbook" as const, label: "Lookbook / Blog", href: "/admin/lookbook", icon: BookOpen },
  { key: "orders" as const, label: "Pesanan & Resi", href: "/admin/orders", icon: ClipboardList },
  { key: "users" as const, label: "Pelanggan", href: "/admin/users", icon: Users },
  { key: "settings" as const, label: "Pengaturan", href: "/admin/settings", icon: Settings },
];

export function AdminShell({ activeSection, children }: AdminShellProps) {
  const { user, isLoading, isAdmin, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paidOrdersToShip, setPaidOrdersToShip] = useState(0);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    void adminService
      .getMetrics()
      .then((m) => {
        if (!active) return;
        setPaidOrdersToShip(m.paidOrdersToShip ?? 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin, activeSection]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-canvas)] p-6">
        <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
          MEMVERIFIKASI AKSES ADMIN...
        </p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-surface-muted)] p-4">
        <div className="w-full max-w-md border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-6">
          <div className="inline-flex items-center gap-2 rounded-[2px] border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--color-danger-fg)]">
            <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>AKSES ADMIN DIBATASI</span>
          </div>
          <h1 className="font-display-section mt-4 text-[var(--color-ink)]">
            HANYA UNTUK ADMIN PUMVE
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
            Anda harus masuk menggunakan akun role ADMIN (`admin@pumve.id`) untuk mengelola katalog,
            Lookbook, Drop Campaign, pelanggan, dan resi pengiriman.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/login">
              <Button variant="primary">MASUK AKUN ADMIN</Button>
            </Link>
            <Link href="/">
              <Button variant="outline">KEMBALI KE BERANDA</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row bg-[var(--color-surface-muted)] text-[var(--color-ink)]">
      {/* Mobile Topbar */}
      <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 md:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu admin"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] hover:bg-[var(--color-surface-muted)] cursor-pointer"
          >
            <Menu className="h-5 w-5" strokeWidth={1.5} />
          </button>
          <Link href="/" target="_blank" rel="noopener noreferrer" aria-label="PUMVE Storefront">
            <BrandLogo variant="wordmark" placement="navbar" />
          </Link>
        </div>
        <span className="rounded-[2px] bg-[var(--color-ink)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--color-inverse)]">
          ADMIN
        </span>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex md:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-[var(--color-overlay-backdrop)]"
          />
          <aside className="relative z-10 flex w-[260px] flex-col justify-between border-r border-[var(--color-border-strong)] bg-[var(--color-surface)] p-5">
            <div>
              <div className="flex items-center justify-between border-b border-[var(--color-hairline)] pb-4">
                <BrandLogo variant="wordmark" placement="navbar" />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Tutup menu admin"
                  className="inline-flex h-8 w-8 items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
              <nav className="mt-4 flex flex-col gap-1.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = item.key === activeSection;
                  const showPaidBadge = item.key === "orders" && paidOrdersToShip > 0;
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex h-11 items-center justify-between gap-2 rounded-[2px] px-3 text-sm font-semibold ${
                        active
                          ? "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                          : "text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" strokeWidth={1.5} />
                        <span>{item.label}</span>
                      </span>
                      {showPaidBadge ? (
                        <span
                          className={`rounded-[2px] px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                            active
                              ? "bg-[var(--color-surface)] text-[var(--color-ink)]"
                              : "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                          }`}
                        >
                          {paidOrdersToShip}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
                <Link
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileOpen(false)}
                  className="mt-2 flex h-11 items-center justify-between rounded-[2px] border border-[var(--color-hairline)] px-3 text-xs font-mono font-semibold uppercase text-[var(--color-ink)] hover:border-[var(--color-border-strong)]"
                >
                  <span>LIHAT TOKO</span>
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Link>
              </nav>
            </div>
            <button
              type="button"
              onClick={logout}
              className="mt-6 h-11 w-full rounded-[2px] border border-[var(--color-control-border)] text-xs font-semibold uppercase tracking-[0.04em] cursor-pointer"
            >
              KELUAR ADMIN
            </button>
          </aside>
        </div>
      ) : null}

      {/* Desktop 240px Sidebar */}
      <aside className="hidden md:flex md:w-[240px] md:shrink-0 md:flex-col md:justify-between border-r border-[var(--color-hairline)] bg-[var(--color-surface)]">
        <div>
          <div className="flex h-[60px] items-center justify-between border-b border-[var(--color-hairline)] px-4">
            <Link href="/" target="_blank" rel="noopener noreferrer" aria-label="Buka Storefront">
              <BrandLogo variant="wordmark" placement="navbar" />
            </Link>
            <span className="rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-inverse)]">
              ADMIN
            </span>
          </div>

          <nav aria-label="Menu Admin" className="flex flex-col gap-1 p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.key === activeSection;
              const showPaidBadge = item.key === "orders" && paidOrdersToShip > 0;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`flex h-11 items-center justify-between gap-2 rounded-[2px] px-3 text-sm font-semibold transition-colors ${
                    active
                      ? "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                      : "text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {showPaidBadge ? (
                    <span
                      title={`${paidOrdersToShip} pesanan PAID siap dikemas`}
                      className={`shrink-0 rounded-[2px] px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                        active
                          ? "bg-[var(--color-surface)] text-[var(--color-ink)]"
                          : "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                      }`}
                    >
                      {paidOrdersToShip}
                    </span>
                  ) : null}
                </Link>
              );
            })}

            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex h-10 items-center justify-between rounded-[2px] border border-[var(--color-hairline)] px-3 font-mono text-xs font-semibold uppercase text-[var(--color-ink)] hover:border-[var(--color-border-strong)]"
            >
              <span>LIHAT TOKO (TAB BARU)</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            </Link>
          </nav>
        </div>

        <div className="border-t border-[var(--color-hairline)] p-4">
          <p className="text-sm font-semibold text-[var(--color-ink)] truncate">
            {user?.fullName || "Admin Ops"}
          </p>
          <p className="font-mono text-xs text-[var(--color-ink-muted)] truncate">
            {user?.email || "admin@pumve.id"}
          </p>
          <button
            type="button"
            onClick={logout}
            className="mt-3 h-9 w-full rounded-[2px] border border-[var(--color-hairline)] text-xs font-semibold uppercase tracking-[0.04em] hover:border-[var(--color-border-strong)] cursor-pointer"
          >
            KELUAR
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
