# Functional, Architecture & UI/Responsive Audit Report — Phase Q1 (`PRJ-01` PUMVE)

| Atribut | Nilai Terukur |
| :--- | :--- |
| **Tanggal Audit** | 16–17 Desember 2026 |
| **Baseline Build** | `v3.1-D5.3` (`NEXT_PUBLIC_USE_MOCK=false`, Go API + PostgreSQL 17 `pumve_db`) |
| **Static & Baseline Health** | Go `go vet ./...` & `go test ./...` (**7/7 test packages PASS**), FE `npm run lint` (**0 error**), `0` direct `fetch()`, `0` privacy leak (`44191`/`Garut`/`Tarogong`), `0` Non-Goals v1 |
| **Live Functional E2E (`q1_functional_e2e.mjs`)** | **23 / 23 PASS** (`TC-007` – `TC-029`, latensi API `1ms–90ms`) |
| **Browser UI & Responsive (`q1_ui_responsive_audit.mjs`)** | **48 / 48** viewport-page checks PASS (`375x812`, `390x844`, `768x1024`, `1440x900`), **0** horizontal scroll, **0** console error/hydration, **0** broken image, **`TC-043` PASS**, **`TC-044` PASS** |
| **Temuan Defect Terbuka** | `0 P0`, `0 P1`, **`1 P2`** (`BUG-Q1-001` — 5 kelas Tailwind `< 12px` pada komponen Panel Admin) |

---

## 1. Static Code, Architecture, Privacy & Non-Goals Audit (`TC-001` – `TC-006`)

| ID | Aspek Audit | Target | Hasil Aktual | Status |
| :--- | :--- | :--- | :--- | :--- |
| **`TC-001`** | Service Layer Isolation (`src/app/`, `src/components/`) | `0` pemanggilan `fetch(` langsung | **`0`** pemanggilan (`DIRECT_FETCH_COUNT=0`) | **PASS** |
| **`TC-002`** | Sender Origin Privacy (`03-dev/frontend/src/`) | `0` kemunculan `44191`, `Garut`, `Tarogong` | **`0`** kemunculan | **PASS** |
| **`TC-003`** | Strict Non-Goals v1 (Wishlist, Manual Voucher, Rating, Live Chat, Guest Checkout) | `0` fitur terlarang di Storefront | **`0`** wishlist, **`0`** voucher manual, **`0`** rating/bintang di storefront (`Star` hanya dipakai di `AdminProductDrawer.tsx:486` untuk tombol *"Jadikan Utama"* di Admin), **`0`** widget live chat (hanya tautan WA CS `628991957673` di `src/lib/whatsapp.ts`), `/checkout` wajib login/register | **PASS** |
| **`TC-004`** | WCAG Font Floor (`< 12px` di `03-dev/frontend/src/`) | `0` ukuran teks `< 12px` | Ditemukan **5 kelas `text-[10px]` / `text-[11px]`** di UI **Panel Admin** (`AdminProductDrawer.tsx:474,484`, `AdminShell.tsx:159,228`, `admin/products/page.tsx:787`); **0** di Storefront → dicatat sebagai **`BUG-Q1-001` (`P2`)** | **FAIL (`P2`)** |
| **`TC-005`** | Editorial Copy Cleanup (Storefront UI) | `0` copywriting developer di UI Storefront | `0` pada halaman Storefront aktif (hanya ada di komentar kode internal & dokumentasi kit internal `/design-system`) | **PASS** |
| **`TC-006`** | Baseline Lint, Env & Backend Unit/Integration Tests | Lint `0` error, `.env.local` mock `false`, Go vet & test PASS | `NEXT_PUBLIC_USE_MOCK=false`, `npm run lint` (`FE_LINT_EXIT=0`), `go vet ./...` (`BE_VET_EXIT=0`), `go test -count=1 ./...` (**7/7 test packages PASS**, `BE_TEST_EXIT=0`) | **PASS** |

---

## 2. Live Functional E2E Suite (`04-qa-testing/scripts/q1_functional_e2e.mjs`)

Dieksekusi langsung ke `03-dev/backend/bin/api.exe` (`:8080`) + `npm run start` (`:3000`) dengan database bersih:

| ID | Skenario Uji | Status | Latency | Detail Observasi Nyata (`e2e_results.json`) |
| :--- | :--- | :--- | :--- | :--- |
| **`TC-007`** | Backend `/health` & DB connected | **PASS** | `56 ms` | `200 OK, database=connected` |
| **`TC-008`** | Frontend 16 Main Routes HTTP 200 | **PASS** | `90 ms` (max) | `16/16` routes (`/`, `/catalog`, `/drops`, `/drops/chapter-01-obscura`, `/lookbook`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/forbidden`, `/admin/hero`, `/admin/products`, `/admin/drops`, `/admin/orders`, `/admin/lookbook`, `/admin/users`) merespons `200 OK` |
| **`TC-009`** | `GET /home`, `/categories` & Sender Privacy | **PASS** | `38 ms` | `heroBanner='Koleksi Terbaru'`, `categories=4`, `drop=LIVE`, `posterUrl` ada, `privacyLeak=0` |
| **`TC-010`** | Catalog Filters (`UNISEX`/`MEN`/`WOMEN`/`category`/`size`) | **PASS** | `3 ms` | `UNISEX=4`, `MEN=2`, `WOMEN=2`, produk stok 0 (`chapter-01-archive-boxy-tee-chalk`) `isSoldOut=true`, `1..5` gambar & `sizeChartTemplate` terhidrasi |
| **`TC-011`** | PDP Stock-0 Variant & Dynamic SizeChartTemplate | **PASS** | `2 ms` | `tmpl=Kaos Boxy`, `varL.stock=0` |
| **`TC-012`** | `GET /drops/active` Quota & ServerTime | **PASS** | `2 ms` | `slug=chapter-01-obscura`, `remaining=3`, `discount=50%`, `maxQtyPerUser=1` |
| **`TC-013`** | `GET /lookbook?q=heavyweight` & Detail Slug | **PASS** | `5 ms` | `matches=2`, detail slug `200 OK` |
| **`TC-014`** | Auth Register (`201`, `409` Dup, `422` Short Password) | **PASS** | `62 ms` | `201 created`, `409 dup`, `422 weak password` |
| **`TC-015`** | Auth Login (`401` Invalid, `200` Valid) | **PASS** | `53 ms` | `401 invalid & 200 valid JWT` |
| **`TC-016`** | Guest Cart Sync Stock Clamp & DB Persist | **PASS** | `11 ms` | `qty=999` ter-clamp ke `12` dengan `adjustments`, lalu di-patch ke `1` dan terkonfirmasi di PostgreSQL |
| **`TC-017`** | Profile `GET`/`PATCH /me` | **PASS** | `1 ms` | `GET/PATCH /me 200 OK` |
| **`TC-018`** | Biteship Areas & Address Validation/Primary Switch | **PASS** | `2 ms` | Kode pos 3 digit ditolak `422`, tambah alamat ke-2 `isPrimary: true` otomatis menonaktifkan `isPrimary` alamat pertama |
| **`TC-019`** | Forgot Password Anti-Enumeration & Single-Use Reset | **PASS** | `55 ms` | Terdaftar & tidak terdaftar keduanya `200`, reset via `devResetUrl` `200`, reuse token ditolak `400`, login password baru `200` |
| **`TC-020`** | `POST /shipping/rates` & Zero Sender Leak | **PASS** | `3 ms` | `couriers=4`, `privacyLeak=0` |
| **`TC-021`** | Atomic First-Drop 50% Checkout (`Quota 3 -> 2`) | **PASS** | `16 ms` | `order=PMV-20261216-0104`, `discount=144500`, `ttl=15.0m`, `quota=3->2`, keranjang kosong |
| **`TC-022`** | Checkout `Idempotency-Key` Replay | **PASS** | `2 ms` | Mengembalikan order sama `PMV-20261216-0104`, `quota` tetap `2` |
| **`TC-023`** | Midtrans Dev Simulate Settlement (`PAID`) | **PASS** | `6 ms` | `order=PMV-20261216-0104 -> PAID` + `payment_logs` tercatat |
| **`TC-024`** | Admin Metrics & Status Transitions | **PASS** | `2 ms` | `paidOrdersToShip=1`, `PAID->SHIPPED` ilegal `409`, `PAID->PACKED` `200`, `SHIPPED` tanpa resi `422`, `SHIPPED` valid `200` |
| **`TC-025`** | Live Tracking Privacy & `SHIPPED->DELIVERED` | **PASS** | `1 ms` | `history=3`, `privacyLeak=0`, `DELIVERED 200 OK` |
| **`TC-026`** | Self-Cancel Restores Stock & Quota + Guard on `DELIVERED` | **PASS** | `4 ms` | `stock=11->11`, `quota=2->2`, cancel order `DELIVERED` ditolak `409` |
| **`TC-027`** | Strict Admin Preview Lock (`403` on Customer Routes) | **PASS** | `1 ms` | `/cart`, `/cart/items`, `/me/addresses`, `/shipping/rates`, `/orders` seluruhnya menolak `ADMIN` dengan **`403`** |
| **`TC-028`** | Admin Read Endpoints & No Password Leak | **PASS** | `4 ms` | `/admin/users` (`3` users, 0 `passwordHash`), `/admin/hero`, `/categories`, `/size-charts`, `/lookbook`, `/drops` seluruhnya `200` |
| **`TC-029`** | Admin Product Multi-Image (`0` & `6` -> `422`, `2` -> `201`) & Hard-Delete | **PASS** | `14 ms` | `0-img=422`, `6-img=422`, `2-img=201`, `hard-delete=true` |

---

## 3. Browser Responsive (`375px`–`1440px`), UI State & Accessibility Audit

Dieksekusi nyata menggunakan **Microsoft Edge Headless** via Chrome DevTools Protocol (`04-qa-testing/scripts/q1_ui_responsive_audit.mjs`) pada **12 halaman kunci × 4 viewport (`375x812`, `390x844`, `768x1024`, `1440x900`) = 48 kombinasi**:

### A. Ringkasan 48 Pemeriksaan Viewport (`TC-030` – `TC-042`)
- **Zero Horizontal Overflow (`NFR-001`):** **`48 / 48` PASS** (`overflowFailures: 0`, seluruh halaman memiliki `scrollWidth <= innerWidth`).
- **Broken Images Check:** **`48 / 48` PASS** (`brokenImgFailures: 0` setelah scroll pemicu *lazy loading* `next/image`). *(Catatan teknis: sebelum scroll pemicu, 2 gambar Lookbook di bawah viewport `/` pada `375x812` belum diunduh karena default `loading="lazy"` Next.js; berkas gambar terverifikasi valid di `public/images/editorial/`.)*
- **Console Errors & Hydration Mismatch:** **`48 / 48` PASS** (`consoleErrorFailures: 0`).
- **Computed Font-Size Floor (`NFR-004`):** **`0` elemen teks `< 12px` terukur** pada tampilan utama 48 halaman (`fontBelow12Pages: []`). *(Catatan: 5 kelas `< 12px` pada audit statis `TC-004` muncul khusus saat modal editor Size Chart, drawer `OV08` foto multi-slot, atau badge `paidOrdersToShip > 0` terbuka di Admin Panel).*

### B. Alur UI Interaktif Khusus (`TC-043` & `TC-044`)
- **`TC-043` Strict Admin Preview Lock di UI (`1440x900`):** **PASS**
  - Login UI `admin@pumve.id` → redirect ke `/admin/products`.
  - Di `/`: `hasBagBtn: false`, `hasAccountLink: false`, `hasAdminPanelBtn: true`.
  - Di `/products/panthera-boxy-heavyweight-tee-black`: `hasPreviewBanner: true` (*"MODE PRATINJAU ADMIN"*), `hasAddToCart: false`.
  - Mengakses `/checkout` maupun `/account` otomatis redirect ke **`/admin/orders`**.
- **`TC-044` Guest Cart → Register → `/checkout` Sync (`1440x900`):** **PASS**
  - Guest klik `TAMBAH KE KERANJANG` pada PDP → akses `/checkout` → redirect ke `/login?next=%2Fcheckout`.
  - Klik tautan tab **DAFTAR AKUN** → URL tetap mempertahankan `/register?next=%2Fcheckout`.
  - Submit pendaftaran akun baru → otomatis redirect ke **`/checkout`** dengan status `hasEmptyText: false` dan `hasProductText: true` (*Panthera Boxy Heavyweight Tee* tersinkron utuh).

---

## 4. Pembersihan Pasca-Uji

Seluruh akun uji, keranjang, alamat, pesanan uji, dan log pembayaran uji telah dibersihkan, dan proses server lokal dihentikan:
- `pumve_db`: `users=2`, `addresses=1`, `products=8`, `categories=4`, `size_chart_templates=4`, `lookbook_posts=3`, `orders=0`, `payment_logs=0`, `drop_remaining=3`.
- Listening ports `:8080` & `:3000`: **`0`** proses aktif (`TimeWait` saja).
