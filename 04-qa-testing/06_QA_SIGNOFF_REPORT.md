# Final QA Sign-Off Report — Stage 4 (`PRJ-01` PUMVE)

> ## **Executive Verdict:** **`GO — APPROVED FOR RELEASE (v4.0-QA-SIGNED-OFF)`**
> Seluruh 4 defect yang ditemukan selama pengujian Q1–Q3 (`BUG-Q2-001`, `BUG-Q1-001`, `BUG-Q3-001`, `BUG-Q3-002`) telah ditutup permanen, terverifikasi melalui Build/Lint/Test Gate, dan lolos **100%** pada full regression re-run Q1 + Q2 + Q3 (`0` defect terbuka di seluruh level `P0`–`P3`).

---

## 1. Final Scorecard Ringkas (Pasca-Perbaikan Q4)

| Dimensi Uji | Artefak / Runner | Hasil Akhir | Status |
| :--- | :--- | :--- | :---: |
| **Defect Closure (`P0`–`P3`)** | [03_BUG_LOG.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/03_BUG_LOG.md) | `0` open (`0 P0`, `0 P1`, `0 P2`, `0 P3`); `4/4` `CLOSED — FIXED & VERIFIED` | **PASS** |
| **Backend Build & Go Test Gate** | `03-dev/backend/` (`go vet`, `go test`, `go build`) | `0` vet issues; **`20/20`** unit & integration tests lulus across `6` paket bertes (termasuk `TestSingleUserParallelCheckoutNoDuplicateOrders`, `TestAuthLoginRateLimiter`, `TestSecurityHeadersMiddleware`); `bin/api.exe` & `bin/migrate.exe` built clean | **PASS** |
| **Frontend Build & Static Gate** | `03-dev/frontend/` (`lint`, `build`, static scan) | `DIRECT_FETCH_COUNT = 0`, `FE_PRIVACY_HITS = 0`, `SMALL_FONT_HITS = 0`, `npm run lint` (`0` errors, `0` warnings), `npm run build` (`23/23` routes, `NEXT_PUBLIC_USE_MOCK=false`) | **PASS** |
| **Q1 Functional & SSR E2E** | [q1_functional_e2e.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q1_functional_e2e.mjs) | **`23 / 23 PASS`** (`TC-007`–`TC-029`, `0` failed) | **PASS** |
| **Q1 UI, Responsive & CSP Browser Audit** | [q1_ui_responsive_audit.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q1_ui_responsive_audit.mjs) | **`48 / 48 PASS`** (`375px`–`1440px` × `12` halaman): `overflowFailures = 0`, `brokenImgFailures = 0`, `fontBelow12Pages = []`, `consoleErrorFailures = 0`, `TC-043` & `TC-044` `PASS` | **PASS** |
| **Q2 Read Load (50 VUs) & Concurrency** | [q2_load_concurrency_runner.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q2_load_concurrency_runner.mjs) | **`6 / 6 PASS`**: `3.000` req read load `2211.8 req/s`, `errorRate = 0%`, Aggregate **`p95 = 44.04ms`** (`max endpoint p95 = 131.64ms < 300ms`); **`0` overselling**, **`0` duplicate orders** pada Scenario 3 (`201: 1`, `422 CART_EMPTY: 4`, `23ms`) | **PASS** |
| **Q3 OWASP Top 10 & Sender Privacy** | [q3_security_owasp_audit.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q3_security_owasp_audit.mjs) | **`19 / 19 PASS` (`100%`)**: `SEC-014` brute-force login `429` (`5/15`), `SEC-018` security headers PASS di API, `/uploads/*`, & Frontend `:3000`, `SEC-019` `APP_ENV=production` PASS, **`0` hits** kebocoran asal pengiriman | **PASS** |

---

## 2. Ringkasan Perbaikan Defect Q4

1. **`BUG-Q2-001` (`P1`) — Anti Duplicate-Order Race pada Single-User Parallel Checkout:**
   - [orders.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/handlers/orders.go#L249-L290): Mengunci baris `carts` user (`SELECT id::text FROM carts WHERE user_id = $1 FOR UPDATE`) sebelum re-check `idempotency_key` dan membaca `cart_items`, menjaga urutan lock bebas deadlock (`carts -> idempotency -> product_variants ORDER BY id ASC -> drop_campaigns`) sekaligus menjaga kelangsungan repeat order harga normal (`FR-013`) dan idempotency double-submit (`5A`: `1x 201`, `9x 200`).
2. **`BUG-Q1-001` (`P2`) — WCAG Font Floor `>= 12px`:**
   - Mengganti 5 kelas `< 12px` (`text-[10px]` / `text-[11px]`) menjadi `text-xs` pada [AdminProductDrawer.tsx](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/frontend/src/components/overlays/AdminProductDrawer.tsx#L474-L485), [AdminShell.tsx](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/frontend/src/components/admin/AdminShell.tsx#L159-L228), dan [admin/products/page.tsx](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/frontend/src/app/admin/products/page.tsx#L787).
3. **`BUG-Q3-001` (`P2`) — Brute-Force Rate Limiting Auth Endpoints:**
   - Menambahkan [ratelimit.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/middleware/ratelimit.go) (`10` req/menit per `(ClientIP, normalizedEmail)`, fallback `60` req/menit per `ClientIP`) di [main.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/cmd/api/main.go) pada `/auth/login` dan `/auth/forgot-password`.
4. **`BUG-Q3-002` (`P3`) — Defensive HTTP Security Headers:**
   - Menambahkan middleware global [security_headers.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/middleware/security_headers.go) di router Chi (API & `/uploads/*`) serta `async headers()` di [next.config.ts](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/frontend/next.config.ts#L29-L56).

---

## 3. Final Requirements Traceability Matrix (`FR-001` – `FR-013`, `NFR-001` – `NFR-006`, `v3.1-D5.3` & Non-Goals v1)

| Kode | Cakupan Kebutuhan | Bukti Verifikasi Terbaru | Status |
| :--- | :--- | :--- | :---: |
| **`FR-001` – `FR-002`** | Katalog 8 produk editorial, multi-image 1–5, filter `UNISEX`/`MEN`/`WOMEN`, search, & PDP + `SizeChartTemplate` | `TC-009`, `TC-010`, `TC-011`, `Q1 UI` (`0` broken image) | **PASS** |
| **`FR-003` – `FR-004`** | Registrasi, login JWT, anti-enum forgot password + token SHA-256 single-use, rate-limit brute force | `TC-014`, `TC-015`, `TC-019`, `SEC-005`, `SEC-013`, `SEC-014` (`429`) | **PASS** |
| **`FR-005` – `FR-006`** | Persistent cart sync, stock clamp otomatis, guest cart sync saat register/login -> checkout | `TC-016`, `TC-044`, `Q2 Scenario 6` (`dbCartQty = 4`) | **PASS** |
| **`FR-007` – `FR-008`** | Manajemen buku alamat, validasi kode pos 5 digit, estimasi ongkir Biteship (`4` kurir) | `TC-017`, `TC-018`, `TC-020`, `SEC-012` | **PASS** |
| **`FR-009` – `FR-011`** | Checkout atomik, `Idempotency-Key`, Midtrans Snap + SHA-512 webhook idempoten, self-cancel & expire worker restock | `TC-021`–`TC-026`, `Q2 Scenarios 2–5`, `SEC-015`, Go integration suite | **PASS** |
| **`FR-012`** | Panel Admin: manajemen produk, kategori, size chart, drop campaign, hero beranda, lookbook, user list, & resi pengiriman | `TC-024`, `TC-027`–`TC-029`, `Q1 UI` (`48/48`) | **PASS** |
| **`FR-013`** | First-Drop kuota terbatas `50%` (3 tercepat), countdown server-time, reject `403 DROP_NOT_LAUNCHED` bila `UPCOMING`, 1 klaim/user | `TC-012`, `TC-021`, `Q2 Scenario 2 & 3`, `SEC-010` | **PASS** |
| **`NFR-001` – `NFR-002`** | Performance (`p95 < 300ms` @ 50 VUs) & Concurrency Integrity (`0` overselling, `0` duplicate order) | `Q2 Scenario 1` (`p95 = 44.04ms`, `0%` error), `Scenarios 2–6` (`6/6 PASS`) | **PASS** |
| **`NFR-003`** | Keamanan OWASP Top 10, upload MIME sniffing guard, CORS whitelist, security headers, privasi pengirim (`0` hit kebocoran origin) | `Q3 Suite` **`19/19 PASS`**, `FE_PRIVACY_HITS = 0`, `TC-009`/`TC-020`/`TC-025`/`SEC-007` | **PASS** |
| **`NFR-004`** | Responsif 4 viewport tanpa overflow (`0` > viewport) & lantai tipografi minimum `>= 12px` | `Q1 UI` **`48/48 PASS`**, `SMALL_FONT_HITS = 0`, `fontBelow12Pages = []` | **PASS** |
| **`NFR-005` – `NFR-006`** | Zero error JS/hydration/CSP, Service Layer terpusat (`DIRECT_FETCH_COUNT = 0`), mode live `NEXT_PUBLIC_USE_MOCK=false` | `consoleErrorFailures = 0`, `DIRECT_FETCH_COUNT = 0`, `npm run lint` & `build` `0` errors | **PASS** |
| **Acuan `v3.1-D5.3` & Non-Goals v1** | Strict Admin Preview Lock (`403`), Lookbook `?q=` search, single campaign visual + `/admin/hero`, bebas fitur non-goals v1 (wishlist, kupon bebas, multi-warehouse, COD, review) | `TC-027`, `TC-043`, `TC-013`, audit statis & database (`8` produk seed, `orders=0`) | **PASS** |

---

## 4. Production Go-Live Configuration Checklist (`.env` Wajib Ganti Pra-Deploy)

Sebelum melakukan deployment ke lingkungan produksi, pastikan seluruh variabel lingkungan berikut telah diperbarui dari nilai pengembangan lokal ([03-dev/backend/.env](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/.env) & `03-dev/frontend/.env*`):

| Lokasi | Variabel | Persyaratan Nilai Produksi |
| :--- | :--- | :--- |
| Backend Go | `APP_ENV` | Ubah menjadi **`production`** (menonaktifkan `/dev/midtrans/simulate-settlement` & menyembunyikan `devResetUrl`) |
| Backend Go | `JWT_SECRET` | Ganti ke string acak kriptografis unik minimal 64 byte |
| Backend Go | `DATABASE_URL` | Connection string PostgreSQL produksi dengan `sslmode=require` (atau `verify-full`) |
| Backend Go | `MIDTRANS_SERVER_KEY` & `MIDTRANS_IS_PRODUCTION` | Key asli Midtrans Merchant produksi & `MIDTRANS_IS_PRODUCTION=true` |
| Backend Go | `BITESHIP_API_KEY` | API key Biteship produksi (tetap jaga `BITESHIP_ORIGIN_AREA_ID` & origin di `/admin/settings` privat internal backend) |
| Backend Go | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Kredensial SMTP transaksional resmi agar email reset password & konfirmasi bayar terkirim nyata |
| Backend Go | `GOOGLE_CLIENT_ID` | Client ID OAuth 2.0 Web produksi dari Google Cloud Console |
| Backend Go | `CORS_ALLOWED_ORIGINS`, `APP_BASE_URL`, `FRONTEND_URL` | Origin HTTPS domain produksi resmi (`https://...`), hindari `*` atau `localhost` |
| Frontend Next.js | `NEXT_PUBLIC_USE_MOCK`, `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`, `NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | `NEXT_PUBLIC_USE_MOCK=false`, URL API & Snap JS domain HTTPS produksi (serta tambahkan domain produksi ke `images.remotePatterns` & CSP di `next.config.ts`) |

---

## 5. Status Lingkungan Pasca-Verifikasi Akhir

- `pumve_db`: `users = 2`, `user_addresses = 1`, `products = 8`, `categories = 4`, `size_chart_templates = 4`, `lookbook_posts = 3`, `orders = 0`, `payment_logs = 0`, `drop_remaining = 3`, `password_reset_tokens = 0`.
- `03-dev/backend/uploads/`: hanya berisi `8` aset asli (seluruh upload uji sementara sudah dibersihkan).
- Proses & port server: **`PORTS_LISTENING = 0`** (`:8080` dan `:3000` berhenti bersih).
