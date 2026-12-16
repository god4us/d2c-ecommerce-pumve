# QA Test Plan — Stage 4 Phase Q1 (`PRJ-01` PUMVE)

| Metadata | Detail |
| :--- | :--- |
| **Project ID & Name** | `PRJ-01` — **PUMVE Official D2C E-Commerce Web App** |
| **Baseline Build** | **`v3.1-D5.3`** (Stage 3 Final Pre-QA Polish) |
| **PRD Reference** | `01-prd-ux/PRD.md` (`Locked v1.0`), `02-ui-design/design-tokens.json`, `02-ui-design/03_PAGE_INVENTORY.json` |
| **Changelog History** | `_agent/CHANGELOG.md` (`v3.1-D1` s.d. `v3.1-D5.3`) |
| **Environment Lokal** | Frontend Next.js (`http://localhost:3000`, `NEXT_PUBLIC_USE_MOCK=false`)<br>Backend Go (`http://localhost:8080/api/v1`, binary `03-dev/backend/bin/api.exe`)<br>Database PostgreSQL 17 (`pumve_db`) |
| **Akun Uji Seed** | Customer: `rifky@pumve.id` / `password123` (alamat demo Jakarta Selatan `12110`)<br>Admin: `admin@pumve.id` / `admin12345` |
| **Mode Integrasi (Dual-Mode)** | `NEXT_PUBLIC_USE_MOCK=false` (Full-Stack API + PostgreSQL); Midtrans Sandbox Simulator (`APP_ENV=development` + `/dev/midtrans/simulate-settlement`) & Biteship Simulator (`originPostalCode=44191` internal-only, tanpa membocorkan data pengirim) |
| **Prinsip Pengujian Q1** | Read-only terhadap `03-dev/` — audit objektif untuk menemukan *defect* nyata dan memetakan seluruh hasil ke `04-qa-testing/02_FUNCTIONAL_UI_AUDIT.md` dan `04-qa-testing/03_BUG_LOG.md`. |

---

## 1. Acuan Penyelarasan Stage 3 (`v3.1-D5.3` Non-Defect Reference)

Perubahan penyelarasan desain & arsitektur dari `v3.1-D5.1` s.d. `v3.1-D5.3` di bawah ini adalah **spesifikasi resmi terbaru** (bukan *defect*):

1. **Strict Admin Preview Lock:**
   - Backend menolak token `ADMIN` (`403 Forbidden`) pada `/api/v1/cart*`, `/api/v1/me/addresses*`, `/api/v1/shipping/*`, `/api/v1/orders*`, dan `/api/v1/dev/midtrans/simulate-settlement`; `/api/v1/me` tetap terbuka.
   - Storefront menyembunyikan tombol `BAG`, `UnpaidOrderTopStrip`, dan tautan `/account`; PDP & First-Drop menampilkan mode pratinjau Admin (`MODE PRATINJAU ADMIN — KELOLA DI PANEL`); halaman transaksi (`/checkout`, `/account*`, `/orders/*`) melakukan *redirect* ke `/admin/orders`.
2. **Sender Origin Privacy (`44191` / Garut / Tarogong):**
   - `BITESHIP_ORIGIN_POSTAL_CODE` dan `BITESHIP_ORIGIN_AREA_ID` hanya digunakan internal di sisi server untuk kalkulasi tarif Biteship. Tidak ada teks `44191`, `Garut`, atau `Tarogong` di kode storefront (`03-dev/frontend/src/`) maupun JSON respons `/home`, `/shipping/rates`, dan `/orders/:orderCode/tracking`.
3. **Single Hero (`/admin/hero`) & Single Campaign Visual:**
   - Homepage (`/`) mengelola 1 slot tunggal Hero melalui `/admin/hero` (`GET/PUT /api/v1/admin/hero`) tanpa tabel multi-banner.
   - First-Drop Campaign (`OV13`) menggunakan 1 field `Gambar Visual Campaign` (`posterUrl` & `bannerUrl`) yang dirender nyata di `/` dan `/drops`.
4. **Gender Filter (`UNISEX`/`PRIA`/`WANITA`), Multi-Image (`1–5`), & Size Chart Templates:**
   - Katalog (`/catalog` & `OV02`) menampilkan 3 filter Gender (`UNISEX` sebagai default awal, `PRIA`, `WANITA` tanpa `SEMUA` dan tanpa filter/tag `Cutting Siluet`).
   - Produk mendukung 1–5 foto (`422` jika `0` atau `> 5`), template Size Chart dinamis (`Kaos Boxy`, `Atasan Oversized / Jaket`, `Celana Wide / Baggy`, `Topi / All Size`), serta `DELETE /api/v1/admin/products/:id` (hard-delete jika belum ada di `order_items`, soft-archive jika sudah pernah dipesan).
5. **Lookbook Search Box (`?q=`):**
   - Halaman `/lookbook` disederhanakan menjadi header monokrom ringkas + Search Box (`GET /api/v1/lookbook?q=`) + tombol Reset tanpa tombol filter tag.
6. **Auth Enhancements, User Monitoring & Cart Sync Fix:**
   - Mendukung Forgot/Reset Password (`/forgot-password`, `/reset-password`), Google OAuth Dual-Mode (`POST /api/v1/auth/google`), `/admin/users`, badge jumlah order `PAID` di sidebar Admin, serta sinkronisasi Guest Cart + parameter `?next=` yang diselesaikan atomik sebelum *redirect* pasca-Register/Login.

---

## 2. Matriks Traceability Test Cases (`TC-001` – `TC-044`)

### A. Static Architecture, Privacy & Non-Goals (`NFR-003`, `NFR-004`, `NFR-006`)
| ID | Requirement / Rule | Skenario Uji | Expected Result |
| :--- | :--- | :--- | :--- |
| `TC-001` | `NFR-006` Service Layer Isolation | Scan `fetch(` langsung pada `src/app/` & `src/components/` | `0` pemanggilan `fetch()` langsung |
| `TC-002` | `NFR-003` Sender Privacy (FE) | Scan `44191`, `Garut`, `Tarogong` di `03-dev/frontend/src/` | `0` kemunculan |
| `TC-003` | Non-Goals v1 (Wishlist, Voucher, Rating, Chat) | Audit komponen & halaman untuk wishlist (`Heart`), manual voucher/loyalty, rating bintang, live chat widget | `0` fitur Non-Goals ditemukan; hanya link WA CS `628991957673` |
| `TC-004` | `NFR-004` WCAG Font Floor | Audit kelas utilitas Tailwind `< 12px` (`text-[8px]`..`text-[11px]`) di `03-dev/frontend/src/` | Catat temuan aktual bila ada class `< 12px` |
| `TC-005` | Editorial Copy Cleanup | Scan teks teknis (`// ATOMIC`, `SERVER SYNC`, `0% Marketplace Markup`, `ADR-006`) di storefront | `0` copywriting developer di storefront |
| `TC-006` | Baseline Build & Unit Test | Jalankan `npm run lint`, verifikasi `NEXT_PUBLIC_USE_MOCK=false`, `go vet ./...`, dan `go test -count=1 ./...` | Lint `0` error, Go vet `0`, seluruh Go unit/integration tests PASS |

### B. Health, Public Storefront, Catalog & Lookbook (`FR-001`, `FR-002`, `FR-003`, `FR-013`)
| ID | FR / Acuan | Skenario Uji | Expected Result |
| :--- | :--- | :--- | :--- |
| `TC-007` | Infra Health | `GET /api/v1/health` | `200`, `database: "connected"` |
| `TC-008` | SSR / App Routes | `GET` 16 route utama FE (`/`, `/catalog`, `/drops`, `/drops/chapter-01-obscura`, `/lookbook`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/forbidden`, `/admin/hero`, `/admin/products`, `/admin/drops`, `/admin/orders`, `/admin/lookbook`, `/admin/users`) | Semua merespons `200 OK` |
| `TC-009` | `FR-001` + `D5.3` Home | `GET /api/v1/home` & `GET /api/v1/categories` | `heroBanner` terisi, `categories` = 4, `activeDropSummary` `LIVE` + `posterUrl` terisi, `0` kebocoran `44191`/`Garut`/`Tarogong` |
| `TC-010` | `FR-002` + `D5.2` Catalog Filter | `GET /api/v1/products` dengan `?gender=UNISEX`, `MEN`, `WOMEN`, `q`, `category`, `size`, `sort` | Data cocok filter; produk stok 0 bertanda `isSoldOut: true`; setiap produk punya `1..5` foto & `sizeChartTemplate` |
| `TC-011` | `FR-003` + `D5.2` PDP & Template | `GET /api/v1/products/:slug` | Varian stok `0` tetap tampil dengan `stockQty: 0`; `sizeChartTemplate.columns` & `rows` terhidrasi |
| `TC-012` | `FR-013` + `D5.2` Active Drop | `GET /api/v1/drops/active` | `200`, `serverTime` ada, `remainingQuota = 3`, `discountPercent = 50`, `maxQtyPerUser = 1`, `products` terisi |
| `TC-013` | `D5.3` Lookbook Search | `GET /api/v1/lookbook?q=heavyweight` & `GET /api/v1/lookbook/:slug` | Mengembalikan artikel yang cocok (`heavyweight`); detail slug `200 OK` |

### C. Auth, Cart Sync, Profile, Address & Password Reset (`FR-004`, `FR-005`, `FR-007`)
| ID | FR / Acuan | Skenario Uji | Expected Result |
| :--- | :--- | :--- | :--- |
| `TC-014` | `FR-004` Register Valid & Edge | Register `qa.e2e.q1@pumve.id` (`201`), register duplikat (`409`), password `< 8` (`422`) | Status code & validation errors sesuai kontrak |
| `TC-015` | `FR-004` Login Valid & Invalid | Login password salah (`401`), login valid (`200` + JWT) | JWT valid diterbitkan |
| `TC-016` | `FR-007` Cart Sync Stock Clamp | `POST /api/v1/cart/sync` qty > `stock_qty` lalu `GET /api/v1/cart` | `200`, qty ter-clamp ke `stock_qty`, `adjustments` terisi, item tersimpan di PostgreSQL |
| `TC-017` | `FR-005` Profile `GET`/`PATCH /me` | Update nama/telepon profil customer | `200`, data profil ter-update |
| `TC-018` | `FR-005` Biteship Areas & Address | `GET /api/v1/shipping/areas?q=jakarta`; `POST /me/addresses` kode pos 3 digit (`422`); tambah 2 alamat `isPrimary: true` (`201`) | Alamat ke-1 otomatis `isPrimary: false` saat alamat ke-2 `isPrimary: true` |
| `TC-019` | `D5.1` Forgot & Reset Password | `POST /auth/forgot-password` (registered & unregistered keduanya `200`) + `POST /auth/reset-password` via `devResetUrl` + uji reuse token | Reset sukses `200`, reuse token ditolak `400`, login password baru `200` |

### D. Shipping, Atomic Checkout, Payment, Fulfillment & Self-Cancel (`FR-006`, `FR-008`, `FR-009`, `FR-010`, `FR-012`, `FR-013`)
| ID | FR / Acuan | Skenario Uji | Expected Result |
| :--- | :--- | :--- | :--- |
| `TC-020` | `FR-008` + `NFR-003` Shipping Rates | `POST /api/v1/shipping/rates` | `200`, kurir tersedia, `0` kebocoran `44191`/`Garut`/`Tarogong` |
| `TC-021` | `FR-009` + `FR-013` First-Drop Checkout | `POST /api/v1/orders` dengan `Idempotency-Key` pada item drop | `201`, `promoApplied: true`, diskon `50%` maks `1 pcs`, `expiresAt` ~15m, `remaining_quota` `3 → 2`, keranjang kosong |
| `TC-022` | `FR-009` Order Idempotency | Kirim ulang `POST /api/v1/orders` dengan `Idempotency-Key` sama | Mengembalikan order yang sama, tidak duplikat/kurangi stok lagi |
| `TC-023` | `FR-010` Midtrans Dev Settlement | `POST /api/v1/dev/midtrans/simulate-settlement` | `200`, status order menjadi `PAID` dan `payment_logs` tercatat |
| `TC-024` | `FR-012` + `D5.2` Admin Fulfillment | Admin `GET /admin/metrics` (`paidOrdersToShip >= 1`), `PAID→SHIPPED` (`409`), `PAID→PACKED` (`200`), `PACKED→SHIPPED` tanpa resi (`422`), `PACKED→SHIPPED` valid (`200`) | Semua transisi & guard berjalan tepat |
| `TC-025` | `FR-006` + `NFR-003` Live Tracking | Customer `GET /api/v1/orders/:code/tracking`, lalu Admin `SHIPPED→DELIVERED` | `200` linimasa Biteship, `0` kebocoran `44191`/`Garut`/`Tarogong`, `DELIVERED` `200` |
| `TC-026` | `FR-006` Self-Cancel & Restore | Customer seed checkout drop → `CANCELLED` (`POST /cancel`); lalu uji cancel order `DELIVERED` | Stok & `remaining_quota` kembali utuh saat cancel `PENDING_PAYMENT`; cancel `DELIVERED` ditolak `409` |

### E. Strict Admin Preview Lock & Admin CRUD (`FR-011` + `v3.1-D5.3`)
| ID | FR / Acuan | Skenario Uji | Expected Result |
| :--- | :--- | :--- | :--- |
| `TC-027` | `D5.3` Admin Role Lock (BE) | Token `ADMIN` panggil `GET /cart`, `POST /cart/items`, `GET /me/addresses`, `POST /shipping/rates`, `POST /orders` | Semua ditolak **`403 Forbidden`** |
| `TC-028` | `D5.1`–`D5.3` Admin Endpoints | `GET /admin/users` (tanpa `passwordHash`), `GET /admin/hero`, `GET /admin/categories`, `GET /admin/size-charts`, `GET /admin/lookbook`, `GET /admin/drops` | Semua `200 OK`, bebas kebocoran password hash |
| `TC-029` | `FR-011` + `D5.2` Admin Product CRUD | Create product dengan `0` foto & `6` foto (`422`), create dengan `2` foto (`201`), lalu `DELETE /admin/products/:id` | Validasi `1–5` foto akurat; hard-delete bersih |

### F. Browser Responsive (`375px`–`1440px`), UI State & A11y (`NFR-001`, `NFR-004`, Flow E2E UI)
| ID | Requirement / Flow | Skenario Uji (4 Viewport: `375x812`, `390x844`, `768x1024`, `1440x900`) | Expected Result |
| :--- | :--- | :--- | :--- |
| `TC-030`–`TC-041` | `NFR-001` Responsive Layout | Uji 12 halaman kunci (`/`, `/catalog`, `/products/[slug]`, `/drops`, `/lookbook`, `/login`, `/register`, `/checkout`, `/account`, `/admin/orders`, `/admin/products`, `/admin/hero`) pada 4 viewport | `scrollWidth <= innerWidth` (`0` horizontal overflow), `0` console error / hydration warning, `0` broken image (`naturalWidth === 0`) |
| `TC-042` | `NFR-004` Computed Font Floor | Ukur computed `font-size` semua elemen teks terlihat pada DOM | `0` elemen teks terlihat dengan `font-size < 12px` |
| `TC-043` | `D5.3` UI Strict Admin Preview | Login `admin@pumve.id` di browser → cek `/`, `/products/[slug]`, `/checkout`, `/account` | Ikon `BAG` & `/account` hilang, banner Pratinjau Admin tampil, akses `/checkout` & `/account` auto-redirect ke `/admin/orders` |
| `TC-044` | `D5.2` UI Guest Cart → Register → Checkout | Guest add item ke Bag → Checkout → `/login?next=%2Fcheckout` → tab Daftar Akun (`?next=%2Fcheckout` terjaga) → Register → mendarat di `/checkout` dengan item utuh | Keranjang terisi utuh di `/checkout` tanpa kosong atau *redirect* nyasar |

---

## 3. Kriteria Exit Gate Stage 4

- **Severity Blockers:** `0` defect terbuka berstatus **`P0` (Critical)** atau **`P1` (Major)**.
- **Integrity & Concurrency:** `0` *overselling* (`stock_qty >= 0`, `remaining_quota >= 0`), idempotency `100%` lulus.
- **Performance (Target Beban Q2):** Latensi p95 API inti `< 300ms` pada `50 concurrent users`.
- **Compliance:** `0` kebocoran privasi pengirim (`44191`/`Garut`/`Tarogong`), `0` fitur Non-Goals v1, `0` horizontal scroll (`375px–1440px`), dan font floor `>= 12px`.
