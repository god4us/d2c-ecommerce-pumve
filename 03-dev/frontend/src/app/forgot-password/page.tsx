"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { authService } from "@/services/authService";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [devResetUrl, setDevResetUrl] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setDevResetUrl("");
    if (!email.trim()) {
      setError("Masukkan alamat email akun Anda.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authService.forgotPassword(email.trim());
      setSuccessMsg(res.message);
      if (res.devResetUrl) {
        setDevResetUrl(res.devResetUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses permintaan reset kata sandi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <Navbar minimal rightLabel="Lupa Kata Sandi" />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 md:p-8">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="stacked" placement="custom" />
            <h1 className="font-display-section mt-5 text-[var(--color-ink)]">LUPA KATA SANDI</h1>
            <p className="mt-2 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
              Masukkan email terdaftar Anda. Kami akan mengirimkan tautan atur ulang kata sandi
              yang berlaku selama 30 menit.
            </p>
          </div>

          {error ? (
            <div
              role="alert"
              className="mt-5 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-danger-fg)]"
            >
              {error}
            </div>
          ) : null}

          {successMsg ? (
            <div className="mt-5 space-y-3 border border-[var(--color-success-fg)]/30 bg-[var(--color-success-bg)] p-4 text-xs text-[var(--color-success-fg)]">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <p className="font-medium leading-relaxed">{successMsg}</p>
              </div>
              {devResetUrl ? (
                <div className="border-t border-[var(--color-success-fg)]/20 pt-3">
                  <p className="font-mono text-xs font-semibold uppercase">
                    DEV SANDBOX LINK (SMTP PLACEHOLDER):
                  </p>
                  <Link
                    href={devResetUrl.replace(/^https?:\/\/[^/]+/, "")}
                    className="mt-1 block break-all font-mono underline"
                  >
                    {devResetUrl}
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col gap-4">
            <Input
              label="Email Akun"
              type="email"
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alamat@email.com"
            />
            <Button type="submit" variant="primary" fullWidth isLoading={isSubmitting}>
              KIRIM TAUTAN RESET
            </Button>
          </form>

          <div className="mt-6 border-t border-[var(--color-hairline)] pt-4 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>KEMBALI KE HALAMAN MASUK</span>
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
