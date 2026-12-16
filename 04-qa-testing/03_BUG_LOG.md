# Bug Log — Stage 4 QA (`PRJ-01` PUMVE)

| Summary Metric | Jumlah Terbuka | Total Selesai / Closed |
| :--- | :---: | :---: |
| **Total Defect Terbuka** | **0** | **4** (`CLOSED — FIXED & VERIFIED`) |
| **`P0` (Critical / Blocker)** | **0** | **0** |
| **`P1` (Major)** | **0** | **1** (`BUG-Q2-001`) |
| **`P2` (Medium)** | **0** | **2** (`BUG-Q1-001`, `BUG-Q3-001`) |
| **`P3` (Minor / Info)** | **0** *(+1 catatan teknis lazy-image)* | **1** (`BUG-Q3-002`) |

---

## Daftar Defect Aktual

### `BUG-Q1-001` — Penggunaan Ukuran Font `< 12px` (`text-[10px]` & `text-[11px]`) pada Elemen Panel Admin

- **Severity:** `P2` (Medium — Kepatuhan WCAG / Tipografi Minimum `12px` sesuai `NFR-004`)
- **Status:** **`CLOSED — FIXED & VERIFIED`** (Ditutup pada Stage 4 Phase Q4)
- **Komponen Diperbaiki:**
  1. [AdminProductDrawer.tsx](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/frontend/src/components/overlays/AdminProductDrawer.tsx#L474-L485): mengganti `text-[10px]` & `text-[11px]` menjadi `text-xs`.
  2. [AdminShell.tsx](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/frontend/src/components/admin/AdminShell.tsx#L159-L228): mengganti `text-[11px]` badge `PAID` mobile & desktop menjadi `text-xs`.
  3. [admin/products/page.tsx](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/frontend/src/app/admin/products/page.tsx#L787): mengganti `text-[11px]` header kolom Size Chart menjadi `text-xs`.
- **Verifikasi Regresi:** Scan regex `text-\[([0-9]|10|11)px\]` di `03-dev/frontend/src/` = **`0` hits** (`SMALL_FONT_HITS=0`), dan `q1_ui_responsive_audit.mjs` mencatat **`fontBelow12Pages = []`** across `48/48` viewport-page checks.

---

### `BUG-Q2-001` — Single-User Parallel Checkout Race Membuat Multiple Orders dari 1 Keranjang (Tanpa Row Lock pada `carts`)

- **Severity:** `P1` (Major — *Concurrency Race Condition*, Duplikasi Order & Pemotongan Stok Ganda per User)
- **Status:** **`CLOSED — FIXED & VERIFIED`** (Ditutup pada Stage 4 Phase Q4)
- **Perbaikan Diterapkan:**
  - [orders.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/handlers/orders.go#L249-L290): `CreateOrder` kini mengunci baris `carts` milik user (`SELECT id::text FROM carts WHERE user_id = $1 FOR UPDATE`) sebelum melakukan re-check `idempotency_key` dan membaca `cart_items`, sehingga seluruh checkout paralel dari user yang sama ter-serialize deterministik tanpa deadlock maupun duplikasi order.
  - [orders_integration_test.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/handlers/orders_integration_test.go): menambahkan `TestSingleUserParallelCheckoutNoDuplicateOrders` (**PASS**).
- **Verifikasi Regresi:** Re-run `q2_load_concurrency_runner.mjs` Scenario 3 **PASS** (`23ms`: `201 = 1`, `422 CART_EMPTY = 4`, `0` error `500`, `dbUserDropOrders = 1`, `dbRemainingQuota = 2`, serta Scenario 5A idempotency double-submit tetap **`201 = 1`, `200 = 9`**).

---

### `BUG-Q3-001` — Tidak Ada Rate-Limiting / Proteksi Brute-Force pada Endpoint Autentikasi (`POST /api/v1/auth/login`)

- **Severity:** `P2` (Medium — OWASP `A07:2021 Identification and Authentication Failures`)
- **Status:** **`CLOSED — FIXED & VERIFIED`** (Ditutup pada Stage 4 Phase Q4)
- **Perbaikan Diterapkan:**
  - [ratelimit.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/middleware/ratelimit.go) & [main.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/cmd/api/main.go): menambahkan `MemoryRateLimiter` + `AuthEmailRateLimit` (`10` req/menit per `(ClientIP, normalizedEmail)` dengan fallback aman `60` req/menit per `ClientIP`) pada `POST /api/v1/auth/login` dan `POST /api/v1/auth/forgot-password` (mengembalikan `429 Too Many Requests` + `Retry-After` + `RATE_LIMIT_EXCEEDED`).
  - [ratelimit_test.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/middleware/ratelimit_test.go): menambahkan `TestAuthLoginRateLimiter` (**PASS**).
- **Verifikasi Regresi:** Re-run `q3_security_owasp_audit.mjs` `SEC-014` **PASS** (`15` percobaan login gagal beruntun: `10x 401`, diikuti `5x 429 Too Many Requests`), tanpa memblokir 20 akun berbeda di Q2.

---

### `BUG-Q3-002` — HTTP Security Headers Defensif Belum Terpasang pada API Go & Static `/uploads/*`

- **Severity:** `P3` (Minor / Hardening — OWASP `A05:2021 Security Misconfiguration`)
- **Status:** **`CLOSED — FIXED & VERIFIED`** (Ditutup pada Stage 4 Phase Q4)
- **Perbaikan Diterapkan:**
  - [security_headers.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/middleware/security_headers.go) & [main.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/cmd/api/main.go): memasang middleware global `SecurityHeaders` pada Chi router (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, serta CSP ketat terpisah untuk API dan `/uploads/*`), disertai unit test `TestSecurityHeadersMiddleware` di [security_headers_test.go](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/backend/internal/middleware/security_headers_test.go) (**PASS**).
  - [next.config.ts](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/03-dev/frontend/next.config.ts#L29-L56): menambahkan `async headers()` global untuk `/:path*` termasuk CSP yang kompatibel dengan Next.js, Google Fonts, `:8080`, Midtrans Snap, & Google Sign-In.
- **Verifikasi Regresi:** Re-run `q3_security_owasp_audit.mjs` `SEC-018` **PASS** (`apiOk=true`, `uploadsOk=true`, `feOk=true`) dan `q1_ui_responsive_audit.mjs` mencatat **`0` console/CSP error** pada seluruh `48/48` checks.

---

## Catatan Observasi Non-Defect

- **Lazy Loading `next/image` di Bawah Viewport (`/` pada `375x812`):** Saat pemuatan awal halaman `/` tanpa scroll di mobile (`375x812`), gambar Lookbook di bagian bawah halaman (`/images/editorial/p1_ov01.png`, `/images/editorial/p2_ov01.png`) belum diunduh oleh browser karena atribut bawaan `loading="lazy"` dari `next/image`. Begitu halaman di-scroll atau gambar masuk viewport, seluruh asset terunduh `200 OK` dengan `naturalWidth > 0`.
