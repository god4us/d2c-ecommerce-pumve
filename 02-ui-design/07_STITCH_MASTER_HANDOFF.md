# 07_STITCH_MASTER_HANDOFF.md — PUMVE (PRJ-01) Google Stitch Prompts

## 0. Global Visual Guardrails (Wajib Disertakan di Setiap Sesi Stitch)
- **Aesthetic Direction:** Zara.id editorial minimalism fused with architectural Indonesian streetwear precision. 100% Monochrome palette.
- **Locked Color Tokens:**
  - Canvas & Surface: `#FFFFFF` (Pure White)
  - Subtle Surface: `#F7F6F3`
  - Brand Primary / Ink: `#0A0A0A` (Obsidian Black)
  - Brand Soft / Inverse Text: `#F4F2ED` (Warm Alabaster)
  - Hairline Border: `1px solid #E5E4E0` (Strong border: `#0A0A0A`)
  - Semantic Badges Only: Success `#14532D` on `#F0FDF4`, Warning `#78350F` on `#FFFBEB`, Danger `#991B1B` on `#FEF2F2`, Info `#1E3A8A` on `#EFF6FF`.
- **Locked Typography:**
  - Display/Editorial: `Syne` (Bold/ExtraBold, uppercase, tight tracking)
  - UI & Body: `Plus Jakarta Sans` (Regular/SemiBold/Bold, `tabular-nums` for IDR prices)
  - Technical/Countdown: `JetBrains Mono` (`tabular-nums` for `DD:HH:MM:SS`, order codes, SKU, resi)
  - **Minimum text size floor:** `>= 12px` everywhere (no 10px/11px micro-text).
- **Brand Logo Lockups (`CMP-00`):**
  - `BRAND-01`: Dynamic leaping puma silhouette above bold extended geometric wordmark `PUMVE`.
  - `BRAND-02`: Clean horizontal bold extended geometric wordmark `PUMVE` (used in sticky navbar).
  - `BRAND-03`: Split capsule emblem (left warm alabaster `#F4F2ED` with black leaping puma; right `#0A0A0A` with `#F4F2ED` `PUMVE` wordmark).
- **Strict Non-Goals (DILARANG MUNCUL DI UI):**
  - NO wishlist heart icons on product cards.
  - NO manual voucher/promo code input fields.
  - NO star ratings or customer reviews.
  - NO floating internal live-chat bubble (use contextual "Hubungi CS via WhatsApp" button/link instead).
  - NO Lorem Ipsum (use realistic Indonesian D2C PUMVE copy & IDR pricing).

---

## STEP 1 — Design System & Component Preview Board (1 Artboard)

### Prompt S1: `PUMVE Monochrome Component & Token Preview Board`
> Create a comprehensive UI Design System & Component Preview Board (`1440 x 1600 px`) for **PUMVE**, an Indonesian D2C editorial streetwear brand, blending Zara.id editorial whitespace with 100% monochrome precision (`#FFFFFF` canvas, `#0A0A0A` obsidian ink, `#F4F2ED` warm alabaster, `1px solid #E5E4E0` hairline borders).
> Display organized sections with clean headings (`Syne` uppercase display, `Plus Jakarta Sans` UI, `JetBrains Mono` tabular numbers, all text `>= 12px`):
> 1. **Brand Marks (`CMP-00`):** Horizontal wordmark `PUMVE`, stacked leaping puma silhouette + `PUMVE`, and split capsule emblem (left `#F4F2ED` with black puma, right `#0A0A0A` with `#F4F2ED` `PUMVE`) in both light and dark modes.
> 2. **Color & Typography Scale:** Monochrome swatches, semantic status pairs (`PAID`, `PENDING_PAYMENT`, `SHIPPED`, `CANCELLED`), and type specimens (`48px Syne`, `24px`, `16px`, `14px`, `12px uppercase`, `tabular-nums` IDR currency `Rp 496.000`).
> 3. **Navigation & Top Bars (`CMP-01`, `CMP-02`):** Desktop `1440x64px` sticky navbar (`PUMVE` left; `FIRST DROP`, `KATALOG`, `LOOKBOOK` center; Search, Account with unpaid dot, `BAG (2)` right) + `40px` black Unpaid Order Reminder Strip (`Rp 513.500 — Selesaikan pembayaran sebelum waktu habis [Lihat Pesanan]`).
> 4. **Buttons & Form Controls (`CMP-03`, `CMP-04`):** `48px` height sharp buttons (`2px` radius): Solid Black primary, Outline secondary, Danger outline (`Batalkan Pesanan`), Disabled/Loading; plus `48px` sharp inputs (`4px` radius) in default, focused, and `422` inline error states.
> 5. **Product Cards & Variant Pills (`CMP-05`, `CMP-06`):** `3:4` portrait editorial cards (`0px` radius, no wishlist heart icon) showing cutting tag (`BOXY CUT`, `OVERSIZED CUT`), product title (`PUMVE Panthera Heavyweight Tee 280gsm`), monochrome price `Rp 289.000`, top-left sharp black `SOLD OUT` badge, and size pills (`S`, `M` selected, `L` strikethrough disabled).
> 6. **First-Drop Countdown & Tracking (`CMP-07`, `CMP-09`):** Dark `#0A0A0A` First-Drop countdown block (`00D : 02H : 14M : 38S` in `JetBrains Mono`) with 3-slot quota meter (`Sisa Kuota Diskon 50%: 2/3 — Maks. 1 pcs/akun`) and Biteship tracking timeline.

---

## STEP 2 — Golden Screens (4 Core Screens — Validate Hierarchy First)

### Prompt S2.1: `W001 — Desktop Editorial Homepage & Upcoming Drop Showcase (1440 x 900)`
> Design a Desktop responsive web homepage (`1440 x 900 px`) for **PUMVE** inspired by Zara.id's high-fashion editorial layout in strict monochrome (`#FFFFFF` background, `#0A0A0A` ink, `#F4F2ED` warm alabaster).
> - **Top Bars:** Optional `40px` obsidian top alert strip (`Tagihan Rp 314.000 menunggu pembayaran — Selesaikan dalam 14:22 [Bayar Sekarang]`) above a `64px` white sticky navbar with `PUMVE` geometric wordmark left, `FIRST DROP • LIVE`, `KATALOG`, `LOOKBOOK` center, and Search, Account, `BAG (1)` icons right.
> - **Full-Bleed Editorial Hero:** High-contrast black-and-white streetwear lookbook photography featuring a model in an oversized boxy heavyweight tee, minimal overlay typography in `Syne` (`CHAPTER 01: OBSCURA SILHOUETTE`), concise subcopy (`Direct-to-Consumer Release — 0% Marketplace Markup`), and sharp `48px` CTA buttons (`JELAJAHI KOLEKSI` solid black, `FIRST DROP 50%` outline).
> - **Below Fold Preview:** Split editorial block showcasing **Upcoming Drop Campaign Poster** with the split capsule `PUMVE` emblem (`BRAND-03`), release date (`20 DES 2026 • 20:00 WIB`), and 4-column `3:4` product grid preview with cutting badges (`BOXY`, `OVERSIZED`, `BAGGY`, `REGULAR`) and monochrome IDR prices (no wishlist hearts).

### Prompt S2.2: `M001 — Mobile Editorial Homepage & Unpaid Order Strip (390 x 844)`
> Design a Mobile web homepage (`390 x 844 px`) for **PUMVE** matching `W001` in 100% monochrome Zara.id editorial style.
> - **Top Chrome:** `40px` black sticky reminder strip (`Rp 314.000 • Batas bayar 14:22` + white `View` pill) above a `56px` white sticky header (Hamburger menu left, `PUMVE` wordmark center, Search + `BAG (1)` right).
> - **Hero:** Full-width `3:4` editorial lookbook banner with bold `Syne` headline (`CHAPTER 01: OBSCURA`), cutting callout (`BOXY & OVERSIZED FIT`), and full-width `48px` black CTA `BELANJA SEKARANG`.
> - **Second Fold:** Horizontal swipeable category pills (`SEMUA`, `BAJU`, `CELANA`, `FIRST DROP`) and a 2-column portrait product grid (`3:4` ratio, sharp `SOLD OUT` tag on sold-out item, cutting tag `BOXY CUT`, price `Rp 289.000`, zero wishlist icons).

### Prompt S2.3: `W002 — Desktop First-Drop Launch Page: Server Countdown & 3 Tercepat 50% (1440 x 900)`
> Design the dedicated **First-Drop Launch Page** (`/drops/chapter-01`, `1440 x 900 px`) for **PUMVE** (`FR-013`).
> - **Hero Campaign Split (`#0A0A0A` Obsidian Editorial Block):** Left side displays the official dark campaign poster with the `PUMVE` split capsule emblem (`BRAND-03`); right side presents `FIRST DROP EXCLUSIVE`, server-synced `JetBrains Mono` countdown (`00D : 00H : 12M : 45S` — labeled `WAKTU SERVER TERVERIFIKASI`), and a crisp **3-Slot Promo Quota Meter** (`PROMO 3 PEMBELI TERCEPAT: DISKON 50% — SISA 2 DARI 3 SLOT • MAKS. 1 PCS/AKUN`).
> - **Drop Collection Grid (`#FFFFFF` Surface Below):** 4-column grid of drop-eligible items showing normal price crossed out (`Rp 320.000`) alongside First-Drop 50% promo price (`Rp 160.000`), cutting label (`OVERSIZED 300GSM`), quick size selector (`S M L XL`), and sharp `BELI SEKARANG` CTA.

### Prompt S2.4: `W004 — Desktop Product Detail Page (PDP) & Variant Selector (1440 x 900)`
> Design the **Product Detail Page** (`/products/panthera-boxy-tee`, `1440 x 900 px`) for **PUMVE** (`FR-003`) inspired by Zara.id's editorial split layout.
> - **Left Column (60% width):** Vertical stack of large `3:4` high-contrast editorial & fabric detail photos (`0px` radius, subtle `1px` border).
> - **Right Sticky Panel (40% width):** Breadcrumb (`KATALOG / BAJU / BOXY`), product title `PUMVE PANTHERA BOXY HEAVYWEIGHT TEE`, sharp cutting tag `BOXY FIT • 280 GSM COTTON COMBED`, tabular price `Rp 289.000` (with subtle note: `First-Drop Promo 50% tersedia saat checkout jika kuota tersisa`), size selector pills (`S` available, `M` selected solid black, `L` out-of-stock diagonal strikethrough disabled, `XL` available), inline `Size Chart (cm)` modal trigger, quantity stepper (`1` / max `5`), full-width `48px` solid black `TAMBAH KE KERANJANG` button, and clean accordions for `Detail Material & Grafis` and `Estimasi Pengiriman Biteship`.

---

## STEP 3 — Adaptive Full-Page Batches (Inspect Drift After Every Batch)

### Batch A — Storefront Discovery & Mobile PDP (4 Screens)
1. **`M002` Mobile First-Drop Launch Page (`390 x 844`):** Stacked mobile adaptation of `W002` with dark `#0A0A0A` campaign poster, server countdown `JetBrains Mono`, 3-slot promo quota indicator (`2/3 Slot Tersisa • Maks 1 pcs/akun`), and 2-column drop product grid.
2. **`W003` Desktop Catalog & Cutting Filter (`1440 x 900`):** Left `260px` clean monochrome filter sidebar (Kategori: `Semua`, `Baju`, `Celana`; Tipe Cutting: `BOXY`, `OVERSIZED`, `REGULAR`, `BAGGY`; Ukuran: `S`, `M`, `L`, `XL`), top search input + sort dropdown (`Terbaru`, `Harga Terendah`, `Harga Tertinggi`), active filter chips, and 4-column portrait product grid with `SOLD OUT` badges and empty-state reset helper.
3. **`M003` Mobile Catalog + `OV02` Filter Bottom Sheet (`390 x 844`):** 2-column portrait product grid with sticky `FILTER & URUTKAN` bar and half-screen sharp monochrome filter sheet (`Kategori`, `Cutting`, `Ukuran`, `Terapkan Filter`).
4. **`M004` Mobile PDP + `OV03` Size Chart Modal (`390 x 844`):** Swipeable `3:4` product photo carousel, size selector pills (`L` disabled), `Size Chart` measurement table modal in centimeters (`Lebar Dada`, `Panjang Badan`, `Panjang Lengan`), and `84px` sticky bottom bar with price + `TAMBAH KE KERANJANG`.

### Batch B — Cart Drawer, Auth & Checkout Flow (4 Screens + Overlays)
1. **`OV01` Shopping Bag Slide-Over Drawer (Desktop `420px` & Mobile `390 x 844`):** Item list with `72x96px` portrait thumbnails, size & cutting label, stock-capped quantity stepper (`- 1 +`), subtle stock-adjusted info banner, subtotal `tabular-nums`, and solid black `LANJUT KE CHECKOUT` CTA.
2. **`W005` & `M005` Authentication: Login / Register + Guest Cart Sync (`1440 x 900` & `390 x 844`):** Centered monochrome card featuring stacked `PUMVE` puma lockup (`BRAND-01`), tab toggle `MASUK` / `DAFTAR AKUN`, sharp `48px` inputs (`Email`, `Password`, `Nama Lengkap`, `No. WhatsApp`) with `422` inline validation state and subtle notice (`Keranjang belanja Anda akan otomatis tersinkronisasi setelah masuk`).
3. **`W006` Desktop Checkout: Biteship Shipping & First-Drop 50% Summary (`1440 x 900`):** 2-column layout (inspired by clean structured checkout) — Left column: Primary Shipping Address card (`Biteship Area ID` + `Ganti / Tambah Alamat` trigger) and Biteship Real-Time Courier selector (`JNE Reguler 2-3 hari Rp 15.000`, `SiCepat BEST 1-2 hari Rp 22.000`, `J&T EZ Rp 16.000`); Right column: Order item summary with automatic `First-Drop 50% Promo (-Rp 144.500)` line item, total breakdown, and `BAYAR SEKARANG` solid black button.
4. **`M006` Mobile Checkout + `OV04` Address Modal + `OV06` Midtrans Snap (`390 x 844`):** Single-column mobile checkout with sticky bottom total & `BAYAR SEKARANG` CTA, plus clean monochrome modals for Biteship area autocomplete address form (`OV04`) and Midtrans Snap QRIS / Virtual Account payment sheet (`OV06`).

### Batch C — Order Lifecycle, Live Tracking & Edge Cases (4 Screens + Overlays)
1. **`W007` Desktop Order Detail: `PENDING_PAYMENT` Countdown & `OV05` Self-Cancel (`1440 x 900`):** Header with copyable order code `PMV-20261215-0001` and `PENDING_PAYMENT` badge, prominent monochrome payment timer box (`Sisa Waktu Bayar: 14m 14s — Slot Diskon 50% Terkunci`), primary `LANJUTKAN PEMBAYARAN (MIDTRANS)` button, secondary `BATALKAN PESANAN` trigger opening `OV05` confirmation dialog (explaining immediate stock & quota release), and contextual `Hubungi CS via WhatsApp` link.
2. **`M007` Mobile Order Detail: `SHIPPED` Live Tracking Biteship (`390 x 844`):** Order status `SHIPPED`, copyable courier tracking number (`JNE • JP8829104412`), vertical **Biteship Live Tracking Timeline** (`Paket dijemput kurir` → `Sortir hub Bandung` → `Dalam pengantaran ke Jakarta Selatan`), item snapshot, and sticky bottom `HUBUNGI CS VIA WHATSAPP` button.
3. **`W008` & `M008` Customer Account Dashboard (`1440 x 900` & `390 x 844`):** Greeting `Hi, Rifky Firdaus`, sub-tabs `RIWAYAT PESANAN` | `BUKU ALAMAT` | `PROFIL` (strictly NO Vouchers or Wishlist tabs), status filter pills, order cards with unpaid countdown strip, and address book cards with `ALAMAT UTAMA` badge.
4. **`W009` / `M009` System Guard (`403`/`404`) & `OV07` Race Condition Dialog (`409`):** Clean architectural `403/404` page + `409 Conflict` modal (`Kuota diskon 50% untuk 3 pembeli tercepat baru saja penuh. Lanjutkan pembelian dengan harga normal Rp 289.000?` with `LANJUT HARGA NORMAL` & `KEMBALI KE KERANJANG` actions).

### Batch D — Admin Panel Minimal Tier 3 (3 Screens + Overlays)
1. **`W010` & `M010` Admin Products, Cutting & SKU Stock Matrix (`1440 x 900` & `390 x 844`):** Left `240px` monochrome sidebar (`Produk & Stok`, `Drop Campaign`, `Pesanan & Resi`), KPI strip (`Total SKU Aktif`, `Stok Menipis`, `Order Perlu Dikirim`), `+ TAMBAH PRODUK` CTA, SKU matrix table (`Thumbnail`, `Nama Produk`, `Cutting`, `Berat`, `Harga`, `Stok S/M/L/XL`, `Status`), and `OV08` slide-over product/variant editor drawer.
2. **`W011` Admin First-Drop Campaign & Banner Manager (`1440 x 900`):** Active campaign card (`CHAPTER 01 FIRST DROP`, `Launch: 20 Des 2026 20:00 WIB`, `Kuota Terklaim: 1/3`, `Diskon: 50%`, `Maks: 1 pcs/akun`), poster uploader (`HERO`, `PROMO`, `UPCOMING`), and drop product selector.
3. **`W012` & `M012` Admin Orders Queue & `OV09` Input Resi Modal (`1440 x 900` & `390 x 844`):** Status filter tabs (`Semua`, `PENDING_PAYMENT`, `PAID`, `PACKED`, `SHIPPED`, `DELIVERED`, `CANCELLED`), order table with tabular IDR amounts, and `OV09` modal requiring `Nama Kurir` + `Nomor Resi` before transitioning `PACKED → SHIPPED` (showing `422` inline error if tracking number is empty).

---

## Drift Inspection Checklist (Wajib Dicek Antar-Batch)
- [ ] **Monokrom Terjaga:** Tidak ada warna aksen liar di luar `#0A0A0A`, `#FFFFFF`, `#F4F2ED`, dan 4 pasangan semantik status.
- [ ] **Tipografi Konsisten:** Semua judul editorial memakai `Syne`, UI memakai `Plus Jakarta Sans`, timer/resi memakai `JetBrains Mono`, dan seluruh teks `>= 12px`.
- [ ] **Zero Non-Goal Creep:** Tidak ada ikon *wishlist* hati, input kode voucher manual, rating bintang, atau *widget live chat* mengambang.