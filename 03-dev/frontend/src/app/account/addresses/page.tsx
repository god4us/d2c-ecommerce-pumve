"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AccountShell } from "@/components/account/AccountShell";
import { Button } from "@/components/ui/Button";
import { useOverlay } from "@/contexts/OverlayContext";
import { addressService } from "@/services/addressService";
import type { UserAddress } from "@/types/address";

export default function AccountAddressesPage() {
  const { openOverlay } = useOverlay();
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAddresses = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await addressService.listAddresses();
      setAddresses(list);
    } catch {
      setAddresses([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAddresses();
    }, 0);
    return () => clearTimeout(t);
  }, [loadAddresses]);

  useEffect(() => {
    const onSaved = () => void loadAddresses();
    window.addEventListener("pumve:address-saved", onSaved);
    return () => window.removeEventListener("pumve:address-saved", onSaved);
  }, [loadAddresses]);

  const handleSetPrimary = async (id: string) => {
    setBusyId(id);
    try {
      await addressService.updateAddress(id, { isPrimary: true });
      await loadAddresses();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await addressService.deleteAddress(id);
      await loadAddresses();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AccountShell activeTab="addresses">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
            BUKU ALAMAT BITESHIP ({addresses.length})
          </h2>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            Alamat terverifikasi Biteship untuk kalkulasi ongkos kirim otomatis saat checkout.
          </p>
        </div>

        <Button type="button" variant="primary" size="compact" onClick={() => openOverlay("OV04")}>
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>TAMBAH ALAMAT</span>
        </Button>
      </div>

      {isLoading ? (
        <div className="mt-5 space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse bg-[var(--color-surface-muted)]" />
          ))}
        </div>
      ) : addresses.length === 0 ? (
        <div className="mt-5 border border-[var(--color-hairline)] bg-[var(--color-surface)] p-10 text-center">
          <p className="text-sm font-semibold text-[var(--color-ink)]">
            Belum ada alamat tersimpan di akun Anda.
          </p>
          <Button
            type="button"
            variant="primary"
            size="compact"
            onClick={() => openOverlay("OV04")}
            className="mt-4"
          >
            + TAMBAH ALAMAT PERTAMA
          </Button>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {addresses.map((addr) => (
            <article
              key={addr.id}
              className={`flex flex-col justify-between gap-4 border bg-[var(--color-surface)] p-5 ${
                addr.isPrimary
                  ? "border-[var(--color-border-strong)]"
                  : "border-[var(--color-hairline)]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--color-ink)]">
                    {addr.recipientName}
                  </p>
                  {addr.isPrimary ? (
                    <span className="rounded-[2px] bg-[var(--color-ink)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--color-inverse)]">
                      ALAMAT UTAMA
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 font-mono text-xs text-[var(--color-ink-secondary)]">
                  {addr.phone}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
                  {addr.addressDetail}, {addr.districtName}, {addr.cityName}, {addr.provinceName}{" "}
                  {addr.postalCode}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-hairline)] pt-3">
                {!addr.isPrimary ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="compact"
                    isLoading={busyId === addr.id}
                    onClick={() => void handleSetPrimary(addr.id)}
                  >
                    JADIKAN UTAMA
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="compact"
                  onClick={() => openOverlay("OV04", { address: addr })}
                >
                  EDIT
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="compact"
                  disabled={busyId === addr.id}
                  onClick={() => void handleDelete(addr.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>HAPUS</span>
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </AccountShell>
  );
}
