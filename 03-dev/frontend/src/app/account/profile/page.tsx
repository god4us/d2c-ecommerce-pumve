"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Info, LogOut, ShieldCheck } from "lucide-react";
import { AccountShell } from "@/components/account/AccountShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import {
  isValidIndonesianPhone,
  sanitizePhoneInput,
  validatePersonName,
} from "@/lib/validation";
import { ApiError, getFieldError, type FieldErrors } from "@/types/api";

export default function AccountProfilePage() {
  const router = useRouter();
  const { user, updateProfile, logout } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const missingPhone = !user?.phone?.trim();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setStatusMessage("");
    setErrorMessage("");

    const localErrors: FieldErrors = {};
    const nameErr = validatePersonName(fullName, "Nama lengkap");
    if (nameErr) localErrors.fullName = nameErr;
    if (!isValidIndonesianPhone(phone)) {
      localErrors.phone =
        "Nomor HP harus nomor Indonesia yang valid (10–15 digit, diawali 08, 628, atau +628).";
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setIsSaving(true);
    try {
      await updateProfile({
        fullName: fullName.trim(),
        phone: sanitizePhoneInput(phone),
      });
      setStatusMessage("Profil Anda berhasil diperbarui.");
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.errors ?? {});
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Gagal memperbarui profil.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AccountShell activeTab="profile">
      <div className="max-w-lg border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
            INFORMASI PROFIL AKUN
          </h2>
          {user?.hasGoogleAuth ? (
            <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--color-ink)]">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Terhubung dengan Google</span>
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
          Perbarui nama lengkap dan nomor WhatsApp aktif untuk notifikasi pengiriman.
        </p>

        {missingPhone ? (
          <div className="mt-4 flex items-start gap-2.5 border border-[var(--color-info-fg)]/30 bg-[var(--color-info-bg)] px-3.5 py-2.5 text-xs text-[var(--color-info-fg)]">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>
              Nomor WhatsApp Anda belum terisi. Tambahkan nomor aktif agar kurir dan tim kami mudah
              menghubungi saat pengiriman.
            </span>
          </div>
        ) : null}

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

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col gap-4">
          <Input label="Email Akun" value={user?.email ?? ""} disabled />
          <Input
            label="Nama Lengkap"
            value={fullName}
            maxLength={100}
            placeholder="Nama lengkap Anda"
            onChange={(e) => setFullName(e.target.value)}
            error={getFieldError(fieldErrors, "fullName")}
          />
          <Input
            label="No. WhatsApp"
            type="tel"
            inputMode="tel"
            maxLength={15}
            value={phone}
            placeholder="08xxxxxxxxxx"
            onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
            error={getFieldError(fieldErrors, "phone")}
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <Button type="submit" variant="primary" isLoading={isSaving}>
              SIMPAN PERUBAHAN
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                logout();
                router.push("/");
              }}
            >
              <LogOut className="h-4 w-4" strokeWidth={1.5} />
              <span>KELUAR AKUN</span>
            </Button>
          </div>
        </form>
      </div>
    </AccountShell>
  );
}
