"use client";

import { useCallback, useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand/BrandLogo";

const SPLASH_STORAGE_KEY = "pumve_mobile_splash_seen_v1";

export function MobileSplash() {
  const [visible, setVisible] = useState(false);
  const [stage, setStage] = useState<"enter" | "reveal" | "exit">("enter");

  const dismiss = useCallback(() => {
    setStage("exit");
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(SPLASH_STORAGE_KEY, "1");
      } catch {
        // Ignore storage restrictions
      }
    }
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 320);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.innerWidth >= 768) return;

    let alreadySeen = false;
    try {
      alreadySeen = window.sessionStorage.getItem(SPLASH_STORAGE_KEY) === "1";
    } catch {
      alreadySeen = false;
    }
    if (alreadySeen) return;

    const showTimer = window.setTimeout(() => {
      setVisible(true);
    }, 0);
    const revealTimer = window.setTimeout(() => setStage("reveal"), 180);
    const exitTimer = window.setTimeout(() => {
      setStage("exit");
      try {
        window.sessionStorage.setItem(SPLASH_STORAGE_KEY, "1");
      } catch {
        // Ignore
      }
    }, 1350);
    const unmountTimer = window.setTimeout(() => setVisible(false), 1680);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(revealTimer);
      window.clearTimeout(exitTimer);
      window.clearTimeout(unmountTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-label="Memuat PUMVE Official Storefront"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between bg-[#0A0A0A] px-6 py-12 text-[#F4F2ED] transition-opacity duration-300 md:hidden ${
        stage === "exit" ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#A3A3A3]">
        EST. 2026 • INDONESIA
      </div>

      <div className="flex flex-col items-center text-center">
        <div
          className={`transition-all duration-500 ease-out ${
            stage === "enter"
              ? "translate-y-4 scale-95 opacity-0"
              : "translate-y-0 scale-100 opacity-100"
          }`}
        >
          <BrandLogo variant="stacked" placement="hero" inverse className="h-16 w-auto" />
        </div>

        <p
          className={`mt-5 font-mono text-xs uppercase tracking-[0.14em] text-[#D4D4D4] transition-all duration-500 delay-150 ${
            stage === "enter" ? "translate-y-2 opacity-0" : "translate-y-0 opacity-100"
          }`}
        >
          CHAPTER 01 — OBSCURA D2C
        </p>
      </div>

      <button
        type="button"
        onClick={dismiss}
        className="rounded-[2px] border border-[#3A3A3A] px-4 py-2 font-mono text-xs uppercase tracking-[0.08em] text-[#D4D4D4] hover:border-[#F4F2ED] hover:text-[#F4F2ED] cursor-pointer"
      >
        LEWATI →
      </button>
    </div>
  );
}
