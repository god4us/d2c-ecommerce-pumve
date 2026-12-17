# PORTFOLIO CARD — PUMVE Official D2C E-Commerce Web App
- **ID & Tahun:** PRJ-01 | 2026
- **Kategori Utama:** `fullstack` / `uiux` (End-to-End Product Design & Tier-3 Production Engineering)
- **Status Saat Ini:** Production Live (`v5.3-FINAL` — Stage 5 Verified & Cloud Deployed)
- **Ringkasan 1 Baris (EN):** Full-stack D2C streetwear e-commerce platform built with Next.js App Router, Go REST API, and PostgreSQL 17 (Supabase + RLS), featuring high-concurrency First-Drop 50% flash launches, Midtrans Snap + SHA-512 webhook reconciliation, Biteship real-time shipping/tracking, and Tier-3 Admin Ops.
- **Ringkasan 1 Baris (ID):** Platform e-commerce D2C streetwear full-stack berbasis Next.js App Router, Go REST API, dan PostgreSQL 17 (Supabase + RLS) dengan promo First-Drop 50% anti-overselling, pembayaran Midtrans Snap + rekonsiliasi webhook SHA-512, ongkir & live tracking Biteship, serta Panel Admin Tier 3.

## 01 / Masalah
Brand fashion lokal baru menghadapi potongan komisi marketplace 5%–10%+, keterbatasan kontrol identitas visual editorial saat peluncuran koleksi perdana (*First-Drop*), risiko *overselling* saat lonjakan trafik rilis terbatas, serta tidak adanya kepemilikan penuh atas data pelanggan dan pengalaman pasca-pembelian.

## 02 / Solusi
Merancang dan membangun platform D2C *end-to-end* dari fase desain sistem hingga rilis produksi *cloud*:
- **UI/UX Design System:** Sistem desain 100% monokrom (*Editorial Monochrome* + 4 pasangan semantik WCAG AA/AAA) dengan kalibrasi tipografi tenang (`Display/Hero 36/26px`, `Body 15/14px`, wordmark `17/15px`), mencakup **Desktop Web App (`02A`, `1440x900`)** dan **Mobile Web App (`02B`, `390x844`)**, 36 app screens (`W001–W018` & `M001–M018`), 4 *Animated Splash* (`P000a–P000d`), 13 *Standalone Overlays* (`OV01–OV13`), dan **428 *Prototype Links* *Zero Dead-End***.
- **Production Engineering (Stage 3–5):** Frontend Next.js App Router (`NEXT_PUBLIC_USE_MOCK=false`, Service Layer terpusat, `0` direct `fetch`), Backend Go REST API (`SELECT ... FOR UPDATE` row-level lock, `Idempotency-Key`, Midtrans Snap + SHA-512 webhook + server-to-server `sync-payment`, auto-expire worker `15m/30m`, self-cancel auto-restore cart, Google OAuth 2.0, MIME-verified upload ke Supabase Storage, serta manajemen asal pengiriman privat melalui `/admin/settings` → singleton `store_settings`), dan PostgreSQL 17 dengan Row Level Security (RLS) aktif.

## Technical & Design Architecture (Modular Matrix)
- **Design (`02-ui-design/`):** FigCraft (`0.20.0`), 56 Local Variables (`autovibeuicraft/tokens/v1` `1.1.0`), 11 Calm Text Styles (`Syne`, `Plus Jakarta Sans`, `JetBrains Mono`, floor `>= 12px`, `tabular-nums`), 13 Master Component Sets (`CMP-00`–`CMP-12`), **5 Halaman Kanonis**, **36 App Screens**, **4 Splash Frames**, **13 Standalone Overlays**, **428 Wired Interactions**.
- **Frontend (`03-dev/frontend/` → Vercel):** Next.js App Router, TypeScript, Tailwind CSS v4, Centralized Service Layer (`httpClient.ts`), Smart Login Redirect, Dynamic Drop Ended/Sold-Out UX, Clean Buyer Editorial Copy, `24` static + `3` dynamic routes.
- **Backend (`03-dev/backend/` → Railway):** Go REST API (`FR-001`–`FR-013`), Midtrans Snap & Core API v2 (`SHA-512` Webhook + Sync-Payment `settlement -> PAID`), Biteship Rates & Live Tracking (`store_settings` origin isolation), Strict Admin Preview Lock (`403` pada endpoint transaksional pembeli), Auth Rate Limiter (`429`), HTTP Security Headers, Google OAuth 2.0 + Contextual WhatsApp CS.
- **Database & Storage (`Supabase`):** PostgreSQL 17 dengan RLS aktif di seluruh tabel publik, `SELECT ... FOR UPDATE` anti-overselling & anti-duplicate-order locks, partial unique index klaim promo per user, serta Supabase Storage bucket untuk media upload aman.
- **QA & Release Verification (`04-qa-testing/` & Stage 5):**
  - Read API Load (`50` VUs, `3,000` req): **`p95 = 44.04ms`** (`2,211.8 req/s`, `0%` error rate).
  - Concurrency & Race Suite: **`0` overselling**, **`0` negative stock/quota**, **`0` duplicate orders** (`6/6` scenarios PASS).
  - Security & Privacy: **`19/19` OWASP Top 10 checks PASS (`100%`)**, Supabase RLS aktif, **`0`** kebocoran lokasi asal pengiriman.
  - UI, Responsive & E2E: **`23/23` Functional E2E PASS**, **`48/48` Browser Responsive Checks PASS** (`375px`–`1440px`, `>= 12px` typography floor, `0` broken images, `0` direct `fetch()`).
  - Automated Tests: **`31/31` Go unit/integration tests + `5` subtests PASS** (`go vet` `0` issues), `npm run lint` (`0` errors), `npm run build` PASS.

## 7 Showcase Assets (`05-portfolio/`, 2x PNG)
1. `00_dribbble_cover_1600x1200.png` — Dribbble Cover (`3200x2400` @2x)
2. `01_behance_hero_cover_1400x900.png` — Behance Hero Cover (`2800x1800` @2x)
3. `02_behance_architecture_pillars_1400x780.png` — Product Architecture & 4 PRD Pillars (`2800x1560` @2x)
4. `03_behance_design_system_1400x980.png` — Design System & Calm Token Architecture (`2800x1960` @2x)
5. `04_behance_flow_first_drop_1400x980.png` — Core Flow Spotlight 1: Editorial, First-Drop 50%, Catalog & Lookbook (`2800x1960` @2x)
6. `05_behance_flow_checkout_admin_1400x980.png` — Core Flow Spotlight 2: Checkout Biteship, Order PAID Confirmation & Admin Tier 3 (`2800x1960` @2x)
7. `06_behance_complete_gallery_1400xAuto.png` — Complete 36 Screens + 4 Splash + 13 Overlays Gallery (`2800x5274` @2x)

## Metrik & Platform Links (Untuk ArchiveAccessIcons)
- **Metrik Nyata:** `p95 = 44.04ms` @ 50 VUs • `0` Overselling (`6/6` Concurrency PASS) • `19/19` OWASP PASS • `23/23` E2E PASS • `48/48` UI/Responsive PASS • `31/31` Go Tests PASS • 428 Prototype Links (4 Flows) • 7 Showcase 2x PNGs Pass
- **Live Demo (Vercel):** `https://d2c-ecommerce-pumve.vercel.app`
- **Backend API (Railway):** `https://d2c-ecommerce-pumve.up.railway.app`
- **API Health Check:** `https://d2c-ecommerce-pumve.up.railway.app/api/v1/health`
- **Dribbble:** `[PLACEHOLDER_DRIBBBLE_URL]`
- **Behance:** `[PLACEHOLDER_BEHANCE_URL]`
- **GitHub:** `[PLACEHOLDER_GITHUB_URL]`
- **Cover File:** `00_dribbble_cover_1600x1200.png`
