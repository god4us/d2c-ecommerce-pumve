"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, MapPin, Package, User as UserIcon } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";

export interface AccountShellProps {
  activeTab: "orders" | "addresses" | "profile";
  children: ReactNode;
}

const TABS = [
  { key: "orders" as const, label: "Riwayat Pesanan", href: "/account", icon: Package },
  {
    key: "addresses" as const,
    label: "Buku Alamat",
    href: "/account/addresses",
    icon: MapPin,
  },
  { key: "profile" as const, label: "Profil", href: "/account/profile", icon: UserIcon },
];

export function AccountShell({ activeTab, children }: AccountShellProps) {
  const router = useRouter();
  const { user, isAuthenticated, isAdmin, isLoading, logout } = useAuth();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      const target = TABS.find((t) => t.key === activeTab)?.href || "/account";
      router.replace(`/login?next=${encodeURIComponent(target)}`);
      return;
    }
    if (isAdmin) {
      router.replace("/admin/orders");
    }
  }, [isLoading, isAuthenticated, isAdmin, activeTab, router]);

  if (isLoading || !isAuthenticated || isAdmin || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-canvas)]">
        <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">
          MEMUAT AKUN PUMVE...
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/account" />

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 md:px-6">
        {/* Account Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-hairline)] pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              Akun Pelanggan • {user.email}
            </p>
            <h1 className="font-display-section mt-1 text-[var(--color-ink)]">
              Hi, {user.fullName}
            </h1>
          </div>

          <Button
            type="button"
            variant="outline"
            size="compact"
            onClick={() => {
              logout();
              router.push("/");
            }}
          >
            <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>KELUAR</span>
          </Button>
        </div>

        {/* 3 Exact Navigation Tabs */}
        <nav
          aria-label="Navigasi Akun"
          className="mt-5 flex overflow-x-auto border-b border-[var(--color-hairline)]"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.key === activeTab;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                className={`inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-5 text-xs font-semibold uppercase tracking-[0.04em] transition-colors ${
                  active
                    ? "border-[var(--color-border-strong)] text-[var(--color-ink)]"
                    : "border-transparent text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.5} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-6">{children}</div>
      </main>

      <Footer />
    </div>
  );
}
