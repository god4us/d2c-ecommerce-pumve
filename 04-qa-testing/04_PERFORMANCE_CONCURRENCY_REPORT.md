# Laporan Pengujian Performa, Beban & Konkurensi (`PRJ-01` PUMVE — Stage 4 Phase Q2)

- **Tanggal Eksekusi:** `2026-12-17` (`startedAt: 2026-12-16T17:46:45.862Z` – `finishedAt: 2026-12-16T17:46:51.845Z`)
- **Lingkungan Pengujian:** `APP_ENV=development` | Backend Go `03-dev/backend/bin/api.exe` (`http://localhost:8080/api/v1`) | PostgreSQL 17 (`pumve_db`) | Host `12` Logical CPUs
- **Kebijakan Uji:** Pengujian dilakukan murni terhadap artefak Phase D5.3 tanpa mengubah kode aplikasi `03-dev/`. Seluruh temuan anomali dicatat objektif di sini dan pada [03_BUG_LOG.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/03_BUG_LOG.md).

---

## 1. Ketersediaan Apache JMeter & Artefak Rencana Uji (`.jmx`)

| Komponen | Status | Detail |
| :--- | :--- | :--- |
| **Apache `jmeter` CLI Lokal** | **Tidak Terpasang** (`JMETER_FOUND=NONE`) | Pemeriksaan `Get-Command jmeter` dan direktori standar (`C:\apache-jmeter*`, `C:\Program Files\apache-jmeter*`, `C:\tools\*`) tidak menemukan biner `jmeter`. |
| **Skrip JMeter Test Plan** | **Tersedia (XML v5.6.3)** | [pumve_load_concurrency.jmx](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/jmeter/pumve_load_concurrency.jmx) (`TG-01` Read Load 50 threads/5s ramp/10 loops × 5 endpoint, `TG-02` 20 threads + `SynchronizingTimer` + `CSVDataSet` untuk First-Drop Quota Race, `TG-03` 10 threads + `SynchronizingTimer` untuk Idempotency Double-Submit, lengkap dengan `ResponseAssertion`, `SummaryReport`, & `AggregateReport`). |
| **Runner Eksekusi Aktual** | **Dijalankan Penuh** | [q2_load_concurrency_runner.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q2_load_concurrency_runner.mjs) mengeksekusi beban HTTP nyata terhadap `:8080/api/v1` + verifikasi invarian `psql` langsung ke `pumve_db`. Data mentah disimpan di [q2_results.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/scripts/q2_results.json). |

### Instruksi Menjalankan Plan JMeter Saat CLI Tersedia
```powershell
jmeter -n `
  -t "04-qa-testing/jmeter/pumve_load_concurrency.jmx" `
  -JHOST=localhost `
  -JPORT=8080 `
  -JPRODUCT_SLUG=panthera-boxy-heavyweight-tee-black `
  -l "04-qa-testing/jmeter/results.jtl" `
  -e -o "04-qa-testing/jmeter/html-report"
```
*(Catatan: isi variabel `-JcustomerToken` dan `-JcustomerAddressId` serta file CSV akun untuk `TG-02`/`TG-03` sesuai dataset target sebelum eksekusi non-GUI.)*

---

## 2. Ringkasan Hasil Pengujian (6 Skenario)

| Skenario | Target / Beban | Hasil | Status |
| :--- | :--- | :--- | :--- |
| **Skenario 1 — Read Load Storefront** | `50` VUs × `12` loops × `5` endpoint (`3.000` req), threshold `p95 < 300ms` & `error = 0%` | Aggregate `p95 = 65.2ms`, `errorRate = 0%`, throughput `1535.8 req/s`; semua endpoint `p95 <= 236.21ms` | **PASS** |
| **Skenario 2 — First-Drop Quota Race** | `20` VUs paralel serentak berebut `3` slot First-Drop `50%` | `201`: `3` (`promoApplied=true`), `409`: `17` (`DROP_QUOTA_EXHAUSTED`, `canContinueNormalPrice=true`), `500`: `0`; DB `remaining_quota = 0`, `dropOrders = 3`, stok `30 -> 27` | **PASS** |
| **Skenario 3 — Single-User Multi-Key Checkout** | `1` user mengirim `5` request `POST /orders` serentak dengan `5` `Idempotency-Key` berbeda dari `1` item keranjang | **`201`: `5` (`createdCount = 5`)**, `0` error; DB `dbUserDropOrders = 1`, `dbRemainingQuota = 2`, namun **4 order duplikat harga normal ikut tercipta dari keranjang yang sama** | **FAIL (`BUG-Q2-001`)** |
| **Skenario 4 — Last-Stock Overselling Race** | `20` VUs paralel membeli varian sisa `stock_qty = 5` | `201`: `5`, `409`: `15`, `500`: `0`; DB `stock_qty: 5 -> 0`, `soldSum = 5` (`0` oversell) | **PASS** |
| **Skenario 5A — Idempotency Double-Submit** | `10` request paralel dengan `Idempotency-Key` identik | `201`: `1`, `200`: `9`; DB hanya `1` order (`PMV-20261216-0119`), stok `18 -> 17`, kuota `3 -> 2` | **PASS** |
| **Skenario 5B — Concurrent Self-Cancel** | `8` request `POST /orders/:code/cancel` paralel pada order `5A` | `200`: `1`, `409`: `7`; status `CANCELLED`, stok kembali tepat `1x` (`17 -> 18`), kuota kembali tepat `1x` (`2 -> 3`) | **PASS** |
| **Skenario 6 — Concurrent Cart Sync Cap** | `5` request `POST /cart/sync` paralel dengan `qty = 20` terhadap varian `stock_qty = 4` | `200`: `5`, `500`: `0`; DB `cart_items.quantity = 4` (`<= maxAllowedStock = 4`) | **PASS** |

---

## 3. Detail Skenario 1 — Read Load Test (`50` Concurrent VUs)

Eksekusi membaca katalog/homepage secara paralel (`3.000` request dalam `1.95` detik, `0` error HTTP):

| Endpoint | Req | Sukses | Error | RPS | Min (ms) | Avg (ms) | p50 (ms) | p90 (ms) | **p95 (ms)** | p99 (ms) | Max (ms) | Gate `p95 < 300ms` |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| `GET /api/v1/home` | 600 | 600 | 0 (`0%`) | 307.2 | 3.93 | 47.52 | 27.45 | 54.63 | **236.21** | 379.96 | 430.46 | **PASS** |
| `GET /api/v1/products` | 600 | 600 | 0 (`0%`) | 307.2 | 11.02 | 34.97 | 27.22 | 46.01 | **101.34** | 185.07 | 249.03 | **PASS** |
| `GET /api/v1/products/:slug` | 600 | 600 | 0 (`0%`) | 307.2 | 12.30 | 27.66 | 24.25 | 43.79 | **53.66** | 76.12 | 92.38 | **PASS** |
| `GET /api/v1/drops/active` | 600 | 600 | 0 (`0%`) | 307.2 | 8.60 | 26.07 | 20.72 | 43.82 | **63.56** | 86.71 | 114.47 | **PASS** |
| `GET /api/v1/lookbook?q=heavyweight` | 600 | 600 | 0 (`0%`) | 307.2 | 2.12 | 24.07 | 21.42 | 36.91 | **44.16** | 57.85 | 100.97 | **PASS** |
| **Aggregate Total** | **3000** | **3000** | **0 (`0%`)** | **1535.8** | **2.12** | **32.06** | **23.97** | **44.68** | **65.20** | **244.23** | **430.46** | **PASS** |

Observasi: `GET /api/v1/home` memiliki ekor latensi tertinggi (`p95 = 236.21ms`, `p99 = 379.96ms`) dibanding endpoint lain karena mengagregasi multi-query (campaign drop, produk unggulan, kategori, lookbook, dan banner hero) tanpa cache in-memory, namun tetap lolos di bawah ambang `300ms`.

---

## 4. Detail Skenario 2–6 — Concurrency & Database Invariant Verification

### Skenario 2: First-Drop Quota Race (`20` VUs vs `3` Slot) — **PASS**
- **Durasi:** `115ms`
- **Respons HTTP:** `201 Created = 3` (`promoAppliedSuccessCount = 3`), `409 Conflict = 17` (`DROP_QUOTA_EXHAUSTED`, `canContinueNormalPrice = true`), `500 = 0`.
- **Invarian PostgreSQL:** `remaining_quota = 0`, `dropOrders = 3`, `stock_qty` varian uji turun tepat `3` unit (`30 -> 27`).

### Skenario 3: Single-User Parallel Multi-Key Checkout (`5` Request) — **FAIL (`BUG-Q2-001`)**
- **Durasi:** `68ms`
- **Expected:** Maksimal `1` order tercipta (transaksi pertama mengunci dan mengosongkan keranjang user), sedangkan `4` request paralel lainnya ditolak `409 Conflict` / `422 CART_EMPTY`. Tidak boleh tercipta lebih dari `1` order dari `1` keranjang maupun double-claim promo.
- **Actual HTTP:** **`201 Created = 5`** (`createdCount = 5`, `serverErrCount = 0`).
- **Invarian PostgreSQL:** `dbUserDropOrders = 1` dan `dbRemainingQuota = 2` (aturan 1 promo per user terjaga), **tetapi `4` request paralel lainnya lolos membentuk `4` order harga normal (`PENDING_PAYMENT`) dari item keranjang yang sama**.
- **Analisis Akar Masalah (`03-dev/backend/internal/handlers/orders.go`):**
  1. Query `carts c JOIN cart_items ci` (`lines 266-278`) tidak mengambil row-level lock `FOR UPDATE` pada baris `carts` milik user, sedangkan `DELETE FROM cart_items` baru dijalankan sebelum `tx.Commit` (`lines 661-669`). Under PostgreSQL `READ COMMITTED`, seluruh `5` transaksi serentak membaca item keranjang yang sama sebelum transaksi pertama sempat menghapus keranjang.
  2. Pada evaluasi First-Drop (`lines 484-525`), ketika transaksi ke-2 s.d. ke-5 menunggu di `drop_campaigns ... FOR UPDATE` dan mendapati `alreadyClaimed == true`, kondisi `if !alreadyClaimed && !allowNormal` (`line 484`) bernilai `false` dan hanya melompati diskon lalu melanjutkan pembuatan order harga normal (`promoApplied = false`, `drop_campaign_id = NULL`), bukannya tertahan lock keranjang atau menolak dengan `409`.
- **Tindak Lanjut:** Dicatat sebagai **`BUG-Q2-001` (`P1` Major)** di [03_BUG_LOG.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/pumve/04-qa-testing/03_BUG_LOG.md).

### Skenario 4: Last-Stock Overselling Race (`20` VUs vs `5` Stock) — **PASS**
- **Durasi:** `48ms`
- **Respons HTTP:** `201 Created = 5`, `409 Conflict = 15`, `500 = 0`.
- **Invarian PostgreSQL:** `dbStockBefore = 5 -> dbStockAfter = 0`, `dbSoldSum = 5`. Row-level lock terurut ascending pada `product_variants` (`FOR UPDATE`) mencegah negative stock & deadlock.

### Skenario 5: Idempotency Double-Submit (`5A`) & Concurrent Self-Cancel (`5B`) — **PASS**
- **`5A` (`10` request paralel dengan `Idempotency-Key` sama, `78ms`):** `201 Created = 1`, `200 OK = 9`. Hanya `1` record order tercatat (`PMV-20261216-0119`), `stock_qty` berkurang tepat `1` (`18 -> 17`), `remaining_quota` berkurang tepat `1` (`3 -> 2`).
- **`5B` (`8` request cancel paralel, `7ms`):** `200 OK = 1`, `409 Conflict = 7`. Status order akhir `CANCELLED`, `stock_qty` pulih tepat `1x` (`17 -> 18`), `remaining_quota` pulih tepat `1x` (`2 -> 3`).

### Skenario 6: Concurrent Cart Sync Capping (`5` Request Paralel `qty = 20` vs `stock = 4`) — **PASS**
- **Durasi:** `21ms`
- **Respons HTTP:** `200 OK = 5`, `500 = 0`.
- **Invarian PostgreSQL:** `dbCartQty = 4` (`<= maxAllowedStock = 4`).

---

## 5. Pembersihan Data Uji & Status Akhir Lingkungan

Setelah seluruh skenario selesai, seluruh tabel transaksi & uji pada `pumve_db` di-reset dengan `TRUNCATE ... RESTART IDENTITY CASCADE` dan di-seed ulang melalui `go run ./cmd/migrate seed`, lalu diverifikasi via `psql` dan `Get-NetTCPConnection`:
- `users = 2` | `user_addresses = 1` | `products = 8` | `orders = 0` | `payment_logs = 0` | `drop_remaining = 3`
- Stok `product_variants` kembali identik ke seed awal (mis. `PMV-PNT-BLK-S = 12`, `PMV-PNT-BLK-M = 18`, `PMV-PNT-BLK-L = 0`, `PMV-PNT-BLK-XL = 6`, `PMV-CRG-OBS-S = 5`, `PMV-CRG-OBS-M = 9`, `PMV-CRG-OBS-L = 4`, `PMV-CRG-OBS-XL = 0`)
- Port listening pada `:8080` dan `:3000`: **`PORTS_LISTENING = 0`**.
