# Laporan Pengujian Keamanan OWASP Top 10 & Privasi Data (`PRJ-01` PUMVE — Stage 4 Phase Q3)

- **Tanggal Eksekusi:** `2026-12-17` (`2026-12-16T18:00:38.927Z` – `18:00:40.175Z`)
- **Lingkungan Pengujian:** `03-dev/backend/bin/api.exe` (`http://localhost:8080/api/v1` mode `development` & `production`), PostgreSQL 17 (`pumve_db`), serta audit static kode `03-dev/frontend/src/` & `next.config.ts`
- **Kebijakan QA:** Pengujian dilakukan objektif tanpa mengubah kode aplikasi `03-dev/`. Seluruh celah nyata dicatat di [03_BUG_LOG.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/03_BUG_LOG.md).
- **Skrip & Bukti Uji:** [q3_security_owasp_audit.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q3_security_owasp_audit.mjs), [q3_results.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q3_results.json), dan [q3_prod_results.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q3_prod_results.json).

---

## 1. Ringkasan Skor & Status per Kategori OWASP / Privasi

| Kategori | Cakupan Pengujian | Total Cek | Lulus | Gagal / Temuan | Status |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **A01 — Broken Access Control** | Guard `401`, RBAC 2 arah (`Customer -> Admin` 16 endpoint & `Admin -> Storefront` 10 endpoint), IDOR alamat & order | 4 | 4 | 0 | **PASS (`100%`)** |
| **A02 — Cryptographic Failures & Privacy (`NFR-003`)** | Hash `bcrypt` & SHA-256 reset token, non-eksposur password di JSON, manipulasi JWT (`alg=none`, tampered, wrong secret), pemindaian `44191`/`garut`/`tarogong` | 3 | 3 | 0 | **PASS (`100%`)** |
| **A03 — Injection (SQLi & XSS)** | 20 query SQLi + login SQLi bypass, static sink `03-dev/frontend/src/`, `Content-Type: application/json` | 2 | 2 | 0 | **PASS (`100%`)** |
| **A04 — Insecure Design & Validation** | Server-time enforcement (`FR-013`), client price/discount/shipping tampering, validasi batas & state transition (`422`/`409`) | 3 | 3 | 0 | **PASS (`100%`)** |
| **A07 — Identification & Auth Failures** | Reset password (anti-enumeration, replay, expiry, short password) + uji brute-force 15 percobaan login | 2 | 1 | 1 (`BUG-Q3-001` `P2`) | **PARTIAL (`50%`)** |
| **A08 & File Upload Security** | Midtrans SHA-512 spoofing + 3x idempotent replay, upload `.svg`/`.html`/`.exe`/MIME spoof/`>5MB`/filename traversal + static `/uploads/../../.env` | 2 | 2 | 0 | **PASS (`100%`)** |
| **A05 — Security Misconfiguration** | CORS origin whitelist (`evil.attacker.test` vs `localhost:3000`), HTTP security headers, guard `APP_ENV=production` | 3 | 2 | 1 (`BUG-Q3-002` `P3`) | **PARTIAL (`67%`)** |
| **Total Keseluruhan (`SEC-001` s.d. `SEC-019`)** | **Seluruh Vektor OWASP Top 10 + Privasi `NFR-003`** | **19** | **17** | **2 (`1 P2`, `1 P3`)** | **89.5% PASS** |

---

## 2. Tabel Detail Test Case Keamanan (`SEC-001` – `SEC-019`)

| ID | Kategori | Vektor / Skenario Uji | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **`SEC-001`** | `A01` | Akses 8 endpoint privat tanpa `Authorization` (`/me`, `/cart`, `/orders`, `/admin/products`, `/admin/users`, `/admin/orders`, `PUT /admin/hero`, `POST /admin/upload`) | Semua `401` | `[401, 401, 401, 401, 401, 401, 401, 401]` | **PASS** |
| **`SEC-002`** | `A01` | Eskalasi JWT `CUSTOMER` ke 16 endpoint `/api/v1/admin/*` (`products`, `categories`, `size-charts`, `drops`, `hero`, `lookbook`, `orders`, `users`, `metrics`, `upload`) | Semua `403` | Seluruh 16 panggilan membalas `403` | **PASS** |
| **`SEC-003`** | `A01` | Kunci transaksi Storefront memakai JWT `ADMIN` ke 10 endpoint (`/cart`, `/cart/items`, `/cart/sync`, `/me/addresses`, `/shipping/areas`, `/shipping/rates`, `/orders`, `/dev/midtrans/simulate-settlement`) | Semua `403` | Seluruh 10 panggilan membalas `403` | **PASS** |
| **`SEC-004`** | `A01` | IDOR lintas customer (`qa.idor.b` mengakses `PATCH`/`DELETE /me/addresses/:idA`, `GET`/`cancel`/`tracking`/`sync-payment /orders/:codeA`, `simulate-settlement`) | Semua `403`/`404`; alamat & order A utuh di DB | `[403, 403, 403, 403, 403, 403, 403]`, pemilik alamat & status `PENDING_PAYMENT` tidak berubah | **PASS** |
| **`SEC-005`** | `A02` | Audit eksposur password di JSON (`register`, `login`, `me`, `admin/users`), hash `users.password_hash` di PostgreSQL, serta `password_reset_tokens.token_hash` | 0 field password di JSON; `bcrypt >= 10`; `token_hash` = SHA-256 hex 64 char | 0 key sensitif, DB `$2a$10$` (cost `10`), `token_hash` length `64` & cocok `SHA-256(rawToken)` | **PASS** |
| **`SEC-006`** | `A02` | JWT manipulatif ke `GET /me`: tampered signature 1 huruf, header `{"alg":"none"}`, secret penyerang, & malformed token `invalid.token` | Semua `401` | `[401, 401, 401, 401]` | **PASS** |
| **`SEC-007`** | `A02` / Privasi | Pemindaian substring case-insensitive `44191`, `garut`, `tarogong` di 13 respons (`/health`, `/home`, `/products`, `/drops/active`, `/lookbook`, `/shipping/rates`, `/orders*`, `404`/`422`/`400`) | `0` hits | **`0` hits** (`privacyHits = []`) | **PASS** |
| **`SEC-008`** | `A03` | 4 payload SQLi (`' OR '1'='1`, `'; DROP TABLE users; --`, `admin'--`, `' UNION SELECT ...`) ke 5 endpoint search + `POST /auth/login` bypass | `0` error `500`, `0` kebocoran hash, login gagal `401`/`422`, tabel `users` utuh | 20 search calls (`0` x `500`, `0` hash leak), login SQLi ditolak `422`, `users` utuh (`4` baris) | **PASS** |
| **`SEC-009`** | `A03` | Static XSS audit di `03-dev/frontend/src/` + kirim `<script>alert('xss')</script>` ke `PATCH /me` & `POST /me/addresses` | 0 sink berbahaya DOM XSS & respons API `application/json` | Frontend: hanya `AuthScreen.tsx:101` mengosongkan `innerHTML = ""`; `PATCH /me -> 200 application/json`, `POST /me/addresses -> 422 application/json` | **PASS** |
| **`SEC-010`** | `A04` | Paksa `POST /orders` memakai `dropCampaignId` campaign `UPCOMING` (`launch_at = NOW() + 2h`) | `403` (`DROP_NOT_LAUNCHED`) | `status = 403`, `data.errorCode = DROP_NOT_LAUNCHED` | **PASS** |
| **`SEC-011`** | `A04` | Kirim `POST /orders` dengan payload manipulatif `totalAmount: 1, discountAmount: 9999999, shippingCost: 0` | Backend menghitung total dari DB + ongkir Biteship | `201 Created`, `subtotal = 419000`, `discount = 0`, `shipping = 15000`, `total = 434000` | **PASS** |
| **`SEC-012`** | `A04` | Boundary validation (`qty` `0`/`-5`, kode pos `1234`/`123456`/`abcde`, produk `0` & `6` foto/`basePrice=-1000`/`weightGram=0`, `SHIPPED` tanpa resi) + transisi ilegal `PENDING_PAYMENT -> DELIVERED` | 10 input invalid = `422`; transisi ilegal = `409` | `[422, 422, 422, 422, 422, 422, 422, 422, 422, 422]` & `illegalTransition = 409` | **PASS** |
| **`SEC-013`** | `A07` | Reset password: email terdaftar vs tidak terdaftar, token palsu, password `< 8` char, pakai valid 1x lalu replay, dan token expired di DB | Anti-enum `200` identik; token palsu/replay/expired = `400`/`422`; short = `422`; valid = `200` | `enumSameMsg = true`, `fake = 400`, `short = 422`, `valid = 200`, `replay = 400`, `expired = 400` | **PASS** |
| **`SEC-014`** | `A07` | Kirim `15` percobaan `POST /auth/login` beruntun dengan kata sandi salah | Ada pembatasan `429 Too Many Requests` | **`429 count = 0/15`** (semua `15` request mengembalikan `401`) | **FAIL (`BUG-Q3-001`)** |
| **`SEC-015`** | `A08` | Webhook `POST /webhooks/midtrans`: `signature_key` palsu, kosong, & `gross_amount` diubah, lalu payload valid `SHA-512` + 3x replay paralel | Spoof = `401` (tetap `PENDING_PAYMENT`); valid + 3x replay = `200` idempoten (`PAID`, tercatat `payment_logs`) | `spoofs = [401, 401, 401]`, `statusAfterSpoof = PENDING_PAYMENT`, `valid = 200`, `replays = [200, 200, 200]`, `final = PAID`, `logs = 4` | **PASS** |
| **`SEC-016`** | `A08` / Upload | Upload `.svg`, `.html`, `.exe` (`MZ`), `fake.jpg` isi HTML (MIME spoof), `> 5MB` (`5.2MB`), filename `../../evil.png` valid PNG, serta `GET /uploads/../../.env` & `/uploads/%2e%2e%2f.env` | Berkas berbahaya = `422`/`413`; filename traversal disanitasi hex acak; `/uploads/..` tidak bocorkan `.env` | `svg=422`, `html=422`, `exe=422`, `spoof=422`, `big=422`, `validTrav=201` (`a64bc45066208805c057435604ee3672.png` aman di `uploads/`), static `[404, 404]`, `envLeaked=false` | **PASS** |
| **`SEC-017`** | `A05` | CORS `OPTIONS` & `GET /home` dengan `Origin: https://evil.attacker.test` vs `http://localhost:3000` | Origin penyerang tidak dipantulkan atau `*` | `evilOpt = none`, `evilGet = none`, `localhost:3000` terizinkan spesifik | **PASS** |
| **`SEC-018`** | `A05` | Audit HTTP security headers pada API (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `Content-Security-Policy`, `Server`) | Header defensif dasar (`X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy`) terpasang | Semua header keamanan bernilai `null` (`server: null` tidak membocorkan versi software) | **FAIL (`BUG-Q3-002`)** |
| **`SEC-019`** | `A05` | Menjalankan `bin/api.exe` dengan `APP_ENV=production`: cek `/dev/midtrans/simulate-settlement` & `POST /auth/forgot-password` (`rifky@pumve.id`) | `simulate-settlement = 404/405` dan `forgot-password = 200` **tanpa** `devResetUrl` | `simulateStatus = 404`, `forgotStatus = 200`, `forgotDataKeys = []` (`hasDevResetUrl = false`) | **PASS** |

---

## 3. Audit Static XSS Frontend (`03-dev/frontend/src/`) & Konfigurasi Header

- Pencarian `Select-String` terhadap `dangerouslySetInnerHTML`, `.innerHTML =`, `eval(`, dan `document.write(` pada seluruh `03-dev/frontend/src/` menemukan **1 baris saja**: `03-dev/frontend/src/components/auth/AuthScreen.tsx:101` (`googleBtnRef.current.innerHTML = "";`) yang hanya mengosongkan kontainer sebelum Google Sign-In SDK merender tombol dan tidak menerima input user.
- `03-dev/frontend/next.config.ts` tidak mendefinisikan `headers()` kustom (selaras dengan temuan `BUG-Q3-002` untuk hardening HTTP headers saat deployment produksi).

---

## 4. Pembersihan Pasca-Uji & Verifikasi Lingkungan Bersih

- File uji upload sementara (`a64bc45066208805c057435604ee3672.png`) dihapus; **8 file asset asli** di `03-dev/backend/uploads/` tetap utuh.
- `pumve_db` di-reset dengan `TRUNCATE ... RESTART IDENTITY CASCADE` dan di-seed ulang melalui `go run ./cmd/migrate seed`:
  - `users = 2` | `user_addresses = 1` | `products = 8` | `orders = 0` | `payment_logs = 0` | `drop_remaining = 3` | `password_reset_tokens = 0`
- Seluruh proses server dihentikan bersih: **`PORTS_LISTENING = 0`**.
