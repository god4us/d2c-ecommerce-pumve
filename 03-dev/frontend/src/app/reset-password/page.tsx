"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { authService } from "@/services/authService";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [doneMessage, setDoneMessage] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!token) {
      setError("Token reset tidak ditemukan pada URL.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authService.resetPassword(token, newPassword);
      setDoneMessage(res.message);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengatur ulang kata sandi. Tautan mungkin sudah kedaluwarsa."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <Navbar minimal rightLabel="Atur Ulang Kata Sandi" />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 md:p-8">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="stacked" placement="custom" />
            <h1 className="font-display-section mt-5 text-[var(--color-ink)]">
              ATUR ULANG KATA SANDI
            </h1>
          </div>

          {error ? (
            <div
              role="alert"
              className="mt-5 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-danger-fg)]"
            >
              {error}
            </div>
          ) : null}

          {doneMessage ? (
            <div className="mt-6 space-y-4 border border-[var(--color-success-fg)]/30 bg-[var(--color-success-bg)] p-4 text-xs text-[var(--color-success-fg)]">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <p className="font-medium leading-relaxed">{doneMessage}</p>
              </div>
              <Link href="/login" className="block">
                <Button variant="primary" fullWidth>
                  MASUK DENGAN KATA SANDI BARU
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col gap-4">
              <Input
                label="Kata Sandi Baru"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
              />
              <Input
                label="Konfirmasi Kata Sandi Baru"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi baru"
              />
              <Button type="submit" variant="primary" fullWidth isLoading={isSubmitting}>
                SIMPAN KATA SANDI BARU
              </Button>
            </form>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--color-canvas)]">
          <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">MEMUAT...</p>
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
