"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, LogOut } from "lucide-react";
import { AccountShell } from "@/components/account/AccountShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setStatusMessage("");
    setErrorMessage("");
    setIsSaving(true);

    try {
      await updateProfile({ fullName, phone });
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
        <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--color-ink)]">
          INFORMASI PROFIL AKUN
        </h2>
        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
          Perbarui nama lengkap dan nomor WhatsApp aktif untuk notifikasi pengiriman.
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

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col gap-4">
          <Input label="Email Akun" value={user?.email ?? ""} disabled />
          <Input
            label="Nama Lengkap"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            error={getFieldError(fieldErrors, "fullName")}
          />
          <Input
            label="No. WhatsApp"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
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
