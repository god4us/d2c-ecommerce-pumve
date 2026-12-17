"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Info } from "lucide-react";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { guestCartStorage } from "@/lib/storage";
import {
  evaluatePassword,
  isValidEmail,
  isValidIndonesianPhone,
  normalizeEmail,
  sanitizePhoneInput,
  validatePersonName,
} from "@/lib/validation";
import { ApiError, getFieldError, type FieldErrors } from "@/types/api";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
          prompt: () => void;
        };
      };
    };
  }
}

export interface AuthScreenProps {
  mode: "login" | "register";
}

export function AuthScreen({ mode }: AuthScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "";

  const { login, register, googleLogin, syncGuestCartAfterAuth } = useAuth();
  const { refreshCart, refreshPendingOrder } = useCart();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [alertError, setAlertError] = useState("");
  const [googleNotice, setGoogleNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasGuestCart, setHasGuestCart] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setHasGuestCart(guestCartStorage.get().length > 0);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const nextQuery = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";

  const completeAuthRedirect = useCallback(
    async (role: "CUSTOMER" | "ADMIN") => {
      if (role === "ADMIN") {
        router.replace("/admin/orders");
        return;
      }
      const cartItemCount = await syncGuestCartAfterAuth();
      void cartItemCount;
      await Promise.all([refreshCart(), refreshPendingOrder()]);
      if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
        router.replace(nextPath);
        return;
      }
      router.replace("/");
    },
    [nextPath, refreshCart, refreshPendingOrder, router, syncGuestCartAfterAuth]
  );

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || USE_MOCK) return;
    if (typeof window === "undefined") return;

    const initGsi = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (res) => {
          if (!res.credential) return;
          setIsSubmitting(true);
          setAlertError("");
          void googleLogin(res.credential)
            .then((u) => completeAuthRedirect(u.role))
            .catch((err) => {
              setAlertError(err instanceof Error ? err.message : "Login Google gagal.");
            })
            .finally(() => setIsSubmitting(false));
        },
      });
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        width: "100%",
        text: "continue_with",
      });
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener("load", initGsi);
      return () => existing.removeEventListener("load", initGsi);
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.body.appendChild(script);
  }, [completeAuthRedirect, googleLogin]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setAlertError("");

    const normalizedEmail = normalizeEmail(email);
    const localErrors: FieldErrors = {};

    if (!isValidEmail(normalizedEmail)) {
      localErrors.email = "Format email tidak valid (maksimal 120 karakter).";
    }

    if (mode === "login") {
      if (!password) {
        localErrors.password = "Kata sandi wajib diisi.";
      }
    } else {
      const nameErr = validatePersonName(fullName, "Nama lengkap");
      if (nameErr) localErrors.fullName = nameErr;

      if (!isValidIndonesianPhone(phone)) {
        localErrors.phone =
          "Nomor HP harus nomor Indonesia yang valid (10–15 digit, diawali 08, 628, atau +628).";
      }

      const pwChecks = evaluatePassword(password);
      if (!pwChecks.isValid) {
        localErrors.password =
          "Kata sandi harus 8–72 karakter dan mengandung minimal 1 huruf dan 1 angka.";
      }

      if (password !== confirmPassword) {
        localErrors.confirmPassword = "Konfirmasi kata sandi tidak cocok.";
      }
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === "login") {
        const user = await login({ email: normalizedEmail, password });
        await completeAuthRedirect(user.role);
      } else {
        const user = await register({
          fullName: fullName.trim(),
          email: normalizedEmail,
          phone: sanitizePhoneInput(phone),
          password,
        });
        await completeAuthRedirect(user.role);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.errors ?? {});
        setAlertError(err.message);
      } else {
        setAlertError("Terjadi kendala saat autentikasi. Silakan coba lagi.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <Navbar minimal rightLabel={mode === "login" ? "Masuk Akun" : "Daftar Akun"} />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 md:p-8">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="stacked" placement="custom" />
            <p className="mt-4 font-mono text-xs uppercase tracking-[0.08em] text-[var(--color-ink-muted)]">
              AKSES ANGGOTA RESMI PUMVE
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 border border-[var(--color-hairline)]">
            <Link
              href={`/login${nextQuery}`}
              className={`flex h-11 items-center justify-center text-xs font-semibold uppercase tracking-[0.06em] ${
                mode === "login"
                  ? "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                  : "bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              }`}
            >
              MASUK
            </Link>
            <Link
              href={`/register${nextQuery}`}
              className={`flex h-11 items-center justify-center text-xs font-semibold uppercase tracking-[0.06em] ${
                mode === "register"
                  ? "bg-[var(--color-ink)] text-[var(--color-inverse)]"
                  : "bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              }`}
            >
              DAFTAR AKUN
            </Link>
          </div>

          {hasGuestCart ? (
            <div className="mt-4 flex items-start gap-2.5 border border-[var(--color-info-fg)]/30 bg-[var(--color-info-bg)] p-3 text-xs text-[var(--color-info-fg)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>
                Keranjang tamu Anda akan digabungkan otomatis ke akun setelah masuk atau mendaftar.
              </span>
            </div>
          ) : null}

          {alertError ? (
            <div
              role="alert"
              className="mt-4 border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-danger-fg)]"
            >
              {alertError}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col gap-4">
            {mode === "register" ? (
              <>
                <Input
                  label="Nama Lengkap"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama lengkap Anda"
                  maxLength={100}
                  error={getFieldError(fieldErrors, "fullName")}
                />
                <Input
                  label="No. WhatsApp"
                  type="tel"
                  inputMode="tel"
                  maxLength={15}
                  value={phone}
                  onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                  placeholder="08xxxxxxxxxx"
                  error={getFieldError(fieldErrors, "phone")}
                />
              </>
            ) : null}

            <Input
              label="Email"
              type="email"
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alamat@email.com"
              error={getFieldError(fieldErrors, "email")}
            />

            <div>
              <Input
                label="Kata Sandi"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "Buat kata sandi" : "Masukkan kata sandi"}
                error={getFieldError(fieldErrors, "password")}
              />
              {mode === "register" ? <PasswordRequirements password={password} /> : null}
              {mode === "login" ? (
                <div className="mt-1.5 text-right">
                  <Link
                    href="/forgot-password"
                    className="font-mono text-xs text-[var(--color-ink-muted)] underline underline-offset-4 hover:text-[var(--color-ink)]"
                  >
                    Lupa kata sandi?
                  </Link>
                </div>
              ) : null}
            </div>

            {mode === "register" ? (
              <Input
                label="Konfirmasi Kata Sandi"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi"
                error={getFieldError(fieldErrors, "confirmPassword")}
              />
            ) : null}

            <Button type="submit" variant="primary" fullWidth isLoading={isSubmitting} className="mt-1">
              {mode === "login" ? "MASUK KE AKUN" : "BUAT AKUN & LANJUTKAN"}
            </Button>
          </form>

          {/* Google OAuth Dual-Mode */}
          <div className="mt-5">
            <div className="relative mb-5 flex items-center justify-center">
              <div className="h-px w-full bg-[var(--color-hairline)]" />
              <span className="bg-[var(--color-surface)] px-3 font-mono text-xs uppercase text-[var(--color-ink-muted)]">
                atau
              </span>
              <div className="h-px w-full bg-[var(--color-hairline)]" />
            </div>

            {GOOGLE_CLIENT_ID && !USE_MOCK ? (
              <div ref={googleBtnRef} className="flex justify-center" />
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  fullWidth
                  onClick={() =>
                    setGoogleNotice(
                      "Login Google belum diaktifkan di konfigurasi frontend. Silakan masuk menggunakan email & kata sandi."
                    )
                  }
                >
                  LANJUTKAN DENGAN GOOGLE
                </Button>
                {googleNotice ? (
                  <p className="mt-2 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-2.5 text-xs text-[var(--color-ink-secondary)]">
                    {googleNotice}
                  </p>
                ) : null}
              </>
            )}

            <p className="mt-2.5 text-center text-xs leading-relaxed text-[var(--color-ink-muted)]">
              Masuk atau buat akun otomatis dengan 1 klik — tidak perlu mendaftar manual terlebih
              dahulu.
            </p>
          </div>

          {USE_MOCK && mode === "login" ? (
            <div className="mt-6 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-3.5">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink-muted)]">
                AKUN DEMO CEPAT (MODE MOCK)
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmail("member@pumve.id");
                    setPassword("password123");
                    setFieldErrors({});
                    setAlertError("");
                  }}
                  className="h-9 border border-[var(--color-control-border)] bg-[var(--color-surface)] px-2.5 font-mono text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-border-strong)] cursor-pointer"
                >
                  Pelanggan Demo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmail("admin@pumve.id");
                    setPassword("admin12345");
                    setFieldErrors({});
                    setAlertError("");
                  }}
                  className="h-9 border border-[var(--color-control-border)] bg-[var(--color-surface)] px-2.5 font-mono text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-border-strong)] cursor-pointer"
                >
                  Admin Studio
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </main>

      <Footer />
    </div>
  );
}
