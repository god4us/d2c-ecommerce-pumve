"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Info } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { guestCartStorage } from "@/lib/storage";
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

  const { login, register, googleLogin } = useAuth();
  const { refreshCart, refreshPendingOrder } = useCart();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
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
      await Promise.all([refreshCart(), refreshPendingOrder()]);
      if (nextPath && nextPath.startsWith("/")) {
        router.replace(nextPath);
        return;
      }
      router.replace(role === "ADMIN" ? "/admin/products" : "/account");
    },
    [nextPath, refreshCart, refreshPendingOrder, router]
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
    setIsSubmitting(true);

    try {
      if (mode === "login") {
        const user = await login({ email, password });
        await completeAuthRedirect(user.role);
      } else {
        const user = await register({ fullName, email, phone, password });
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

  const handleQuickFillDemo = (presetEmail: string, presetPassword: string) => {
    setEmail(presetEmail);
    setPassword(presetPassword);
    setFieldErrors({});
    setAlertError("");
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <Navbar
        minimal
        rightLabel={mode === "login" ? "Masuk Akun" : "Daftar Akun"}
      />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 md:p-8">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="stacked" placement="custom" />
            <p className="mt-4 font-mono text-xs uppercase tracking-[0.08em] text-[var(--color-ink-muted)]">
              OFFICIAL D2C MEMBER ACCESS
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
                  placeholder="cth: Rifky Firdaus"
                  error={getFieldError(fieldErrors, "fullName")}
                />
                <Input
                  label="No. WhatsApp"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="081234567890"
                  error={getFieldError(fieldErrors, "phone")}
                />
              </>
            ) : null}

            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              error={getFieldError(fieldErrors, "email")}
            />

            <div>
              <Input
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "Minimal 8 karakter" : "Masukkan password"}
                error={getFieldError(fieldErrors, "password")}
              />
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

            <Button type="submit" variant="primary" fullWidth isLoading={isSubmitting} className="mt-1">
              {mode === "login" ? "MASUK KE AKUN" : "BUAT AKUN & LANJUTKAN"}
            </Button>
          </form>

          {/* Google OAuth Dual-Mode */}
          <div className="mt-5 border-t border-[var(--color-hairline)] pt-5">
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
                      "Login Google belum diaktifkan di .env.local (NEXT_PUBLIC_GOOGLE_CLIENT_ID belum diisi). Silakan masuk menggunakan email & kata sandi."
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
          </div>

          {(USE_MOCK || process.env.NODE_ENV === "development") && mode === "login" ? (
            <div className="mt-6 border border-[var(--color-hairline)] bg-[var(--color-surface-muted)] p-3.5">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.04em] text-[var(--color-ink-muted)]">
                AKUN DEMO CEPAT ({USE_MOCK ? "MODE MOCK" : "DEV SEED DB"})
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleQuickFillDemo("rifky@pumve.id", "password123")}
                  className="h-9 border border-[var(--color-control-border)] bg-[var(--color-surface)] px-2.5 font-mono text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-border-strong)] cursor-pointer"
                >
                  Customer (Rifky)
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFillDemo("admin@pumve.id", "admin12345")}
                  className="h-9 border border-[var(--color-control-border)] bg-[var(--color-surface)] px-2.5 font-mono text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-border-strong)] cursor-pointer"
                >
                  Admin (Ops)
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
