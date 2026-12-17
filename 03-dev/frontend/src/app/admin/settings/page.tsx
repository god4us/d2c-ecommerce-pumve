"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Lock, MapPin, Search } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import { formatDateWIB } from "@/lib/format";
import { isValidPostalCode } from "@/lib/validation";
import { adminService } from "@/services/adminService";
import type { BiteshipArea } from "@/types/address";
import { ApiError, getFieldError, type FieldErrors } from "@/types/api";
import type { ShippingSettings } from "@/types/admin";

export default function AdminSettingsPage() {
  const { isAdmin } = useAuth();

  const [settings, setSettings] = useState<ShippingSettings | null>(null);
  const [originLabel, setOriginLabel] = useState("");
  const [originAreaId, setOriginAreaId] = useState("");
  const [originPostalCode, setOriginPostalCode] = useState("");

  const [areaQuery, setAreaQuery] = useState("");
  const [areas, setAreas] = useState<BiteshipArea[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const loadSettings = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await adminService.getShippingSettings();
      setSettings(data);
      setOriginLabel(data.originLabel || "");
      setOriginAreaId(data.originAreaId || "");
      setOriginPostalCode(data.originPostalCode || "");
      setAreaQuery(data.originLabel || "");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memuat pengaturan asal pengiriman."
      );
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadSettings();
    }, 0);
    return () => clearTimeout(t);
  }, [loadSettings]);

  useEffect(() => {
    if (!isAdmin || !dropdownOpen) return;
    let active = true;
    const timer = setTimeout(() => {
      void adminService
        .searchAdminShippingAreas(areaQuery)
        .then((res) => {
          if (active) setAreas(res);
        })
        .catch(() => {
          if (active) setAreas([]);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [areaQuery, dropdownOpen, isAdmin]);

  const handleSelectArea = (area: BiteshipArea) => {
    setOriginLabel(area.name);
    setOriginAreaId(area.id);
    setOriginPostalCode(area.postalCode || "");
    setAreaQuery(area.name);
    setDropdownOpen(false);
    setFieldErrors({});
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setErrorMessage("");
    setStatusMessage("");

    const nextErrs: FieldErrors = {};
    if (!originLabel.trim()) {
      nextErrs.originLabel = "Nama kecamatan/kota asal wajib diisi.";
    }
    if (!isValidPostalCode(originPostalCode)) {
      nextErrs.originPostalCode = "Kode pos asal wajib tepat 5 digit angka.";
    }
    if (Object.keys(nextErrs).length > 0) {
      setFieldErrors(nextErrs);
      return;
    }

    setIsSaving(true);
    try {
      const updated = await adminService.updateShippingSettings({
        originLabel: originLabel.trim(),
        originAreaId: originAreaId.trim(),
        originPostalCode: originPostalCode.trim(),
      });
      setSettings(updated);
      setOriginLabel(updated.originLabel);
      setOriginAreaId(updated.originAreaId);
      setOriginPostalCode(updated.originPostalCode);
      setStatusMessage("Lokasi asal pengiriman berhasil diperbarui di server.");
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.errors ?? {});
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Gagal menyimpan pengaturan asal pengiriman.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AdminShell activeSection="settings">
      <div className="flex flex-col gap-6">
        <div className="border-b border-[var(--color-hairline)] pb-4">
          <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
            KONFIGURASI GUDANG &amp; BITESHIP ORIGIN
          </p>
          <h1 className="font-display-section mt-1 text-[var(--color-ink)]">
            PENGATURAN ASAL PENGIRIMAN
          </h1>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 lg:col-span-7">
            <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
              UBAH LOKASI PENGIRIMAN TOKO
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
              Pilih kecamatan atau masukkan kode pos 5 digit gudang PUMVE sebagai titik asal
              kalkulasi ongkos kirim Biteship.
            </p>

            {statusMessage ? (
              <div
                role="status"
                className="mt-4 flex items-center gap-2 border border-[var(--color-success-fg)]/30 bg-[var(--color-success-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-success-fg)]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>{statusMessage}</span>
              </div>
            ) : null}

            {errorMessage ? (
              <div
                role="alert"
                className="mt-4 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-danger-fg)]"
              >
                {errorMessage}
              </div>
            ) : null}

            {isLoading ? (
              <div className="mt-5 h-56 animate-pulse bg-[var(--color-surface-muted)]" />
            ) : (
              <form onSubmit={(e) => void handleSave(e)} className="mt-5 flex flex-col gap-4">
                <div className="relative flex flex-col gap-1.5">
                  <label
                    htmlFor="admin-origin-area-search"
                    className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]"
                  >
                    Cari Kecamatan / Kota Asal (Biteship)
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-ink-muted)]"
                      strokeWidth={1.5}
                    />
                    <input
                      id="admin-origin-area-search"
                      type="text"
                      value={areaQuery}
                      onFocus={() => setDropdownOpen(true)}
                      onChange={(e) => {
                        setAreaQuery(e.target.value);
                        setDropdownOpen(true);
                      }}
                      placeholder="Ketik nama kecamatan, kota, atau kode pos..."
                      className="h-11 w-full rounded-[4px] border border-[var(--color-control-border)] bg-[var(--color-surface)] pl-10 pr-3.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:border-[var(--color-border-strong)] focus:outline-none"
                    />
                  </div>
                  {dropdownOpen && areas.length > 0 ? (
                    <ul
                      role="listbox"
                      className="absolute left-0 right-0 top-[72px] z-30 max-h-56 overflow-y-auto rounded-[4px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] shadow-[var(--shadow-card)]"
                    >
                      {areas.map((area) => (
                        <li key={area.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectArea(area)}
                            className="flex w-full items-start gap-2.5 border-b border-[var(--color-hairline)] px-3.5 py-2.5 text-left text-sm text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] last:border-b-0 cursor-pointer"
                          >
                            <MapPin
                              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-ink-muted)]"
                              strokeWidth={1.5}
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-[var(--color-ink)]">{area.name}</p>
                              <p className="font-mono text-xs text-[var(--color-ink-muted)] tabular-nums">
                                Area ID: {area.id} • Kode Pos: {area.postalCode || "-"}
                              </p>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <Input
                  label="Label Lokasi Asal"
                  value={originLabel}
                  onChange={(e) => setOriginLabel(e.target.value)}
                  placeholder="Nama kecamatan dan kota asal pengiriman"
                  error={getFieldError(fieldErrors, "originLabel")}
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    label="Kode Pos Asal (5 Digit)"
                    inputMode="numeric"
                    maxLength={5}
                    value={originPostalCode}
                    onChange={(e) =>
                      setOriginPostalCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))
                    }
                    placeholder="5 digit kode pos"
                    error={getFieldError(fieldErrors, "originPostalCode")}
                    className="tabular-nums"
                  />
                  <Input
                    label="Biteship Origin Area ID (Opsional)"
                    value={originAreaId}
                    onChange={(e) => setOriginAreaId(e.target.value)}
                    placeholder="ID area Biteship"
                    error={getFieldError(fieldErrors, "originAreaId")}
                    className="font-mono"
                  />
                </div>

                <div className="pt-2">
                  <Button type="submit" variant="primary" isLoading={isSaving}>
                    SIMPAN LOKASI ASAL
                  </Button>
                </div>
              </form>
            )}
          </section>

          <aside className="flex flex-col gap-4 lg:col-span-5">
            <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
              <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                LOKASI AKTIF SAAT INI
              </p>
              <p className="mt-2 text-base font-bold text-[var(--color-ink)]">
                {settings?.originLabel || "Belum diatur"}
              </p>
              <div className="mt-3 space-y-1.5 border-t border-[var(--color-hairline)] pt-3 font-mono text-xs text-[var(--color-ink-secondary)]">
                <p>
                  Kode Pos:{" "}
                  <strong className="text-[var(--color-ink)] tabular-nums">
                    {settings?.originPostalCode || "-"}
                  </strong>
                </p>
                <p className="break-all">
                  Area ID:{" "}
                  <strong className="text-[var(--color-ink)]">
                    {settings?.originAreaId || "-"}
                  </strong>
                </p>
                {settings?.updatedAt ? (
                  <p>Diperbarui: {formatDateWIB(settings.updatedAt)}</p>
                ) : null}
              </div>
            </div>

            <div className="border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-5 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
              <div className="flex items-center gap-2 font-mono font-semibold uppercase text-[var(--color-ink)]">
                <Lock className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>CATATAN PRIVASI SERVER-ONLY</span>
              </div>
              <p className="mt-2">
                Lokasi asal pengiriman disimpan secara eksklusif di basis data server dan hanya
                digunakan di backend untuk menghitung tarif kurir Biteship saat checkout. Data ini
                tidak pernah dikirim ke respons halaman pelanggan maupun repositori publik.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
