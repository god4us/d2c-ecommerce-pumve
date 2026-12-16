import Link from "next/link";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <Navbar />

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <div className="w-full border border-[var(--color-hairline)] bg-[var(--color-surface)] p-8">
          <p className="font-mono text-xs uppercase tracking-[0.08em] text-[var(--color-ink-muted)]">
            Halaman Tidak Ditemukan
          </p>
          <h1 className="font-display-hero mt-4 text-[var(--color-ink)]">ARSIP TIDAK ADA</h1>
          <p className="mt-3 text-sm text-[var(--color-ink-secondary)]">
            Halaman, produk, atau tautan yang Anda cari mungkin telah dipindahkan atau sudah tidak
            tersedia.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link href="/catalog">
              <Button variant="primary">BUKA KATALOG</Button>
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
