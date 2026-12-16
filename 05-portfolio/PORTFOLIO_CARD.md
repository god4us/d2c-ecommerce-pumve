# PORTFOLIO CARD — PUMVE Official D2C E-Commerce Web App
- **ID & Tahun:** PRJ-01 | 2026
- **Kategori Utama:** `uiux`
- **Ringkasan 1 Baris (EN):** Monochrome Zara.id-inspired D2C streetwear storefront with server-synced First-Drop 50% promo, real-time Biteship shipping & tracking, atomic Midtrans checkout, and Tier-3 Admin Ops.
- **Ringkasan 1 Baris (ID):** Website e-commerce D2C streetwear lokal monokrom dengan promo First-Drop 50% tersinkron server, cek ongkir & live tracking Biteship, checkout atomik Midtrans Snap, serta Admin Panel Tier 3.

## 01 / Masalah
Brand fashion lokal baru menghadapi potongan komisi marketplace 5%–10%+, keterbatasan kontrol identitas visual editorial saat peluncuran koleksi perdana (*First-Drop*), serta tidak adanya kepemilikan penuh atas data pelanggan dan pengalaman pasca-pembelian.

## 02 / Solusi
Merancang sistem desain 100% monokrom (*Editorial Monochrome* + 4 pasangan semantik WCAG AA/AAA) dengan kalibrasi tipografi tenang ala Zara.id (`Display/Hero 36/26px`, `Body 15/14px`, wordmark `17/15px`), terorganisasi ke dalam halaman terpisah **Desktop Web App (`02A`, `1440x900`)** dan **Mobile Web App (`02B`, `390x844` *3-Layer App Shell*)**, mencakup 18 layar Desktop (`W001–W018`), 18 layar Mobile (`M001–M018`), 4 frame *Animated Splash* (`P000a–P000d`), 13 *Standalone Overlays* (`OV01–OV13`), serta **428 *Prototype Links* *Zero Dead-End*** pada 4 *Starting Flows* siap implementasi Next.js + Go + PostgreSQL.

## Technical & Design Architecture (Modular Matrix)
- **Design:** FigCraft (`0.20.0`), 56 Local Variables (`autovibeuicraft/tokens/v1` `1.1.0`), 11 Calm Text Styles (`Syne`, `Plus Jakarta Sans`, `JetBrains Mono`, floor `>= 12px`, `tabular-nums`), 13 Master Component Sets (`CMP-00`–`CMP-12`), **5 Halaman Kanonis** (`00 — Portfolio Showcase`, `01 — Design System & Components`, `02A — Desktop Web App (1440px)`, `02B — Mobile Web App (390px)`, `99 — Full-Height Reference`), **36 App Screens** (`18` Desktop `W001–W018` + `18` Mobile `M001–M018`), **4 Splash Frames** (`P000a–P000d`), **13 Standalone Overlays** (`OV01–OV13`), **428 Wired Interactions** (`4` Prototype Flows: 2 Desktop + 2 Mobile), **7762 Total Nodes**, **163 Embedded Images**.
- **Frontend (Target Tier 2/3):** Next.js App Router, TypeScript, Tailwind CSS v4, Service Layer (`NEXT_PUBLIC_USE_MOCK`).
- **Backend (Target Tier 3):** Go REST API (`FR-001`–`FR-013`), Midtrans Snap Webhook (`SHA-512`), Biteship Rates & Live Tracking, Contextual WhatsApp CS.
- **Database (Target Tier 3):** PostgreSQL (`SELECT ... FOR UPDATE` atomic stock lock & 15m/30m order expiration worker).
- **QA:** Visual PNG QA (`--scale 2`) di seluruh tahap (`_qa-phase5/`, `_qa-phase6/`, `_qa-phase6-rev/`, `_qa-final-polish/`, `05-portfolio/`), `validate-tokens.mjs` (0 errors), 0 missing fonts, 0 broken prototype links, 0 orphan screens, 0 dead-end screens, isolasi 100% terverifikasi saat Part C Showcase rebuild.

## 7 Showcase Assets (`05-portfolio/`, 2x PNG)
1. `00_dribbble_cover_1600x1200.png` — Dribbble Cover (`3200x2400` @2x)
2. `01_behance_hero_cover_1400x900.png` — Behance Hero Cover (`2800x1800` @2x)
3. `02_behance_architecture_pillars_1400x780.png` — Product Architecture & 4 PRD Pillars (`2800x1560` @2x)
4. `03_behance_design_system_1400x980.png` — Design System & Calm Token Architecture (`2800x1960` @2x)
5. `04_behance_flow_first_drop_1400x980.png` — Core Flow Spotlight 1: Editorial, First-Drop 50%, Catalog & Lookbook (`2800x1960` @2x)
6. `05_behance_flow_checkout_admin_1400x980.png` — Core Flow Spotlight 2: Checkout Biteship, Order PAID Confirmation & Admin Tier 3 (`2800x1960` @2x)
7. `06_behance_complete_gallery_1400xAuto.png` — Complete 36 Screens + 4 Splash + 13 Overlays Gallery (`2800x5274` @2x)

## Metrik & Platform Links (Untuk ArchiveAccessIcons)
- **Metrik Nyata:** 428 Prototype Links (4 Flows) • 0 Broken Links • 0 Orphan Frames • 0 Dead-End Controls • 0 Missing Fonts • 56 Local Variables • 11 Text Styles • 13 Master Components • 7 Showcase 2x PNGs Pass
- **Dribbble:** `[PLACEHOLDER_DRIBBBLE_URL]`
- **Behance:** `[PLACEHOLDER_BEHANCE_URL]`
- **GitHub:** `[PLACEHOLDER_GITHUB_URL]`
- **Live Demo:** `[PLACEHOLDER_VERCEL_URL]`
- **Cover File:** `00_dribbble_cover_1600x1200.png`
