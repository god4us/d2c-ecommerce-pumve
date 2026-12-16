import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans, Syne } from "next/font/google";
import type { ReactNode } from "react";
import { GlobalOverlays } from "@/components/layout/GlobalOverlays";
import { MobileSplash } from "@/components/layout/MobileSplash";
import { AppProviders } from "@/components/providers/AppProviders";
import "@/styles/tokens.css";
import "./globals.css";

const syne = Syne({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-syne",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "PUMVE — Official D2C Streetwear Storefront",
  description:
    "Platform belanja Direct-to-Consumer streetwear lokal Indonesia — Chapter 01 Obscura, First-Drop 50%, Biteship, dan Midtrans Snap.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${syne.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-[var(--color-canvas)] text-[var(--color-ink)]"
      >
        <AppProviders>
          <MobileSplash />
          {children}
          <GlobalOverlays />
        </AppProviders>
      </body>
    </html>
  );
}
