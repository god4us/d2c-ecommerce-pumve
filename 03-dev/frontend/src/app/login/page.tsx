import { Suspense } from "react";
import { AuthScreen } from "@/components/auth/AuthScreen";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--color-canvas)]">
          <p className="font-mono text-xs uppercase text-[var(--color-ink-muted)]">MEMUAT...</p>
        </div>
      }
    >
      <AuthScreen mode="login" />
    </Suspense>
  );
}
