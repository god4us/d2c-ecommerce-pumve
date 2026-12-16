"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useOverlay } from "@/contexts/OverlayContext";
import { buildWhatsAppCsUrl } from "@/lib/whatsapp";

export function Footer() {
  const { openOverlay } = useOverlay();

  return (
    <footer className="w-full border-t border-[var(--color-hairline)] bg-[var(--color-surface)] text-[var(--color-ink)]">
      {/* Desktop Footer */}
      <div className="mx-auto hidden md:flex h-24 w-full max-w-[1280px] items-center justify-between px-6">
        <div className="flex items-center gap-5">
          <Link href="/" aria-label="PUMVE Beranda">
            <BrandLogo variant="wordmark" placement="footer" />
          </Link>
          <span className="font-mono text-xs text-[var(--color-ink-muted)]">
            © 2026 PUMVE. ALL RIGHTS RESERVED.
          </span>
        </div>

        <nav
          aria-label="Navigasi footer"
          className="flex items-center gap-6 text-xs font-medium uppercase tracking-[0.05em] text-[var(--color-ink-secondary)]"
        >
          <Link href="/drops" className="hover:text-[var(--color-ink)]">
            FIRST DROP
          </Link>
          <Link href="/catalog" className="hover:text-[var(--color-ink)]">
            KATALOG
          </Link>
          <Link href="/lookbook" className="hover:text-[var(--color-ink)]">
            LOOKBOOK
          </Link>
          <button
            type="button"
            onClick={() => openOverlay("OV12")}
            className="uppercase hover:text-[var(--color-ink)] cursor-pointer"
          >
            SHIPPING &amp; RETURNS
          </button>
          <a
            href={buildWhatsAppCsUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--color-ink)]"
          >
            CS WHATSAPP
          </a>
        </nav>
      </div>

      {/* Mobile Compact Footer (<= 128px) */}
      <div className="flex md:hidden max-h-[124px] flex-col items-center justify-center gap-2.5 px-4 py-5 text-center">
        <BrandLogo variant="wordmark" placement="footer" />
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--color-ink-secondary)]">
          <Link href="/catalog" className="hover:text-[var(--color-ink)]">
            Katalog
          </Link>
          <span aria-hidden="true">•</span>
          <Link href="/drops" className="hover:text-[var(--color-ink)]">
            First Drop
          </Link>
          <span aria-hidden="true">•</span>
          <a
            href={buildWhatsAppCsUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--color-ink)]"
          >
            CS WhatsApp
          </a>
        </div>
        <p className="font-mono text-xs text-[var(--color-ink-muted)]">© 2026 PUMVE</p>
      </div>
    </footer>
  );
}
