import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <Navbar />

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <div className="w-full border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-8">
          <div className="inline-flex items-center gap-2 rounded-[2px] border border-[var(--color-danger-fg)]/30 bg-[var(--color-danger-bg)] px-3 py-1 font-mono text-xs font-semibold text-[var(--color-danger-fg)]">
            <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Akses Dibatasi</span>
          </div>

          <h1 className="font-display-section mt-5 text-[var(--color-ink)]">
            ANDA TIDAK MEMILIKI IZIN AKSES
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
            Halaman atau data pesanan ini dibatasi hanya untuk pemilik akun yang sah atau Admin
            PUMVE.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link href="/catalog">
              <Button variant="primary">JELAJAHI KATALOG</Button>
            </Link>
            <Link href="/">
              <Button variant="outline">KEMBALI KE BERANDA</Button>
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
