# PRD — PUMVE Official D2C E-Commerce Web App

| Metadata | Detail |
| :--- | :--- |
| **Project ID** | `PRJ-01` |
| **Nama Proyek** | **PUMVE** — Official D2C E-Commerce Web App |
| **Versi & Status** | **`Locked v1.0`** |
| **Tanggal Lock** | 15 Desember 2026 |
| **Target Tier** | **Tier 3 (Full Production Roadmap):** Bertahap `Tier 1` (UI/UX Prototype) → `Tier 2` (Next.js + Service Layer Mock) → `Tier 3` (Full-Stack Go + PostgreSQL + QA Penuh) |
| **Platform Target** | Responsive Web App — Desktop (`1440px`) & Mobile (`390px`) |
| **Tech Stack** | **FE:** Next.js (App Router) + TypeScript + Tailwind CSS + Service Layer (`NEXT_PUBLIC_USE_MOCK`)<br>**BE:** Go + PostgreSQL<br>**Integrasi:** Midtrans Snap (Payment), Biteship (Ongkir & Live Tracking), WhatsApp Business Link (CS) |
| **Referensi UX** | **Zara.com** (editorial showcase visual dominan, tipografi bersih, katalog menonjolkan detail *cutting* dan grafis produk) |

---

## 1. Problem Statement, Target Pengguna & Business Goals

### 1.1 Problem Statement
Sebagai brand fashion lokal Indonesia baru yang berencana hadir di berbagai saluran (*omnichannel*), **PUMVE** menghadapi tiga hambatan utama jika hanya bergantung pada marketplace pihak ketiga:
1. **Potongan Komisi Platform:** Penjualan di marketplace membebani brand dengan biaya komisi/admin (umumnya 5%–10%+) yang menekan margin atau memaksa harga jual naik. Website resmi D2C memberi **0% biaya komisi marketplace** sehingga PUMVE dapat menawarkan harga rilis terbaik secara langsung.
2. **Kontrol Identitas Visual & Momen *First-Drop*:** Template marketplace yang seragam membatasi penyajian *editorial lookbook* untuk menonjolkan karakter *cuttingan* (Boxy, Oversized, Regular, Baggy) dan grafis khas PUMVE saat peluncuran koleksi perdana sebelum masuk ke e-commerce lain.
3. **Kepemilikan Data Pelanggan:** Marketplace tidak memberikan akses penuh terhadap data pelanggan dan riwayat belanja langsung untuk strategi retensi jangka panjang.

### 1.2 Target Pengguna
Konsumen fashion lokal Indonesia (usia 18–35 tahun, *mobile-first*) yang sudah mengenal PUMVE melalui media sosial atau kampanye rilis, dan menginginkan produk orisinal dengan harga terbaik serta akses tercepat saat *first-drop*.

### 1.3 Business Goals & Success Metrics
* **Kecepatan Transaksi:** Pembeli dapat menyelesaikan alur pilih varian → cek ongkir → *checkout* pembayaran dalam waktu **< 90 detik** (setelah login).
* **Margin & Konversi D2C:** Mengamankan **100% margin bebas komisi marketplace** (di luar biaya transaksi *payment gateway*) dengan target *Checkout Completion Rate* **>= 65%**.
* **Ketahanan Lonjakan *First-Drop*:** Sistem menjamin **0 *overselling*** (tidak ada stok atau kuota promo bernilai negatif akibat *race condition*) dengan waktu respons API inti **`< 300ms` (p95)** pada **50 *concurrent users***.
* **Aksesibilitas Multi-Perangkat:** Pengalaman belanja mulus di rentang viewport **`375px` – `1440px`** dengan **0 *horizontal scroll***.

---

## 2. MVP Scope & Non-Goals v1

### 2.1 In-Scope (MVP v1)
1. **Editorial Showcase & *First-Drop* Launch:** Homepage editorial ala Zara, poster promo & *upcoming launch*, serta halaman rilis koleksi baru (*Drop Page*) dengan *countdown* berbasis waktu server dan promo otomatis diskon 50% bagi 3 pembeli tercepat.
2. **Katalog & Detail Produk (PDP):** Pencarian, filter kategori (Baju, Celana, dll.), filter *cuttingan*, filter ukuran, pengurutan, *Size Chart*, galeri foto detail, dan status stok aktual per varian SKU.
3. **Akun, Alamat & Pesanan:** Registrasi/Login berbasis JWT, profil & buku alamat berformat area Biteship, riwayat pesanan, *live tracking* paket via Biteship, pembatalan mandiri (*Self-Cancel*), dan tombol bantuan kontekstual ke WhatsApp Business.
4. **Keranjang, Ongkir & Pembayaran:** Keranjang belanja dengan sinkronisasi *Guest Cart*, kalkulasi ongkir *real-time* Biteship, penguncian stok atomik, pembayaran Midtrans Snap, verifikasi *webhook*, email konfirmasi lunas, dan *auto-cancel* melewati batas waktu.
5. **Admin Panel Minimal (Tier 3):** Manajemen produk/varian/stok, pengelolaan banner & *Drop Campaign*, serta pemrosesan pesanan dan input nomor resi.

### 2.2 Non-Goals v1 (Ditunda ke v2)
1. ***Guest Checkout* (Checkout Tanpa Akun):** *Guest* dapat mengisi keranjang, tetapi wajib login/daftar saat masuk ke *checkout* agar data pelanggan terekam penuh.
2. **Kode Voucher Manual, Diskon Bertingkat & Poin Loyalty:** v1 hanya mendukung promo otomatis berbasis kuota *First-Drop* (`FR-013`).
3. **Ulasan/Rating Pembeli & Wishlist Permanen:** Ditunda untuk menjaga estetika editorial bersih dan fokus konversi rilis.
4. **Live Chat Internal di Dalam Web:** Digantikan oleh tautan kontekstual menuju **WhatsApp Business PUMVE** di footer dan halaman detail pesanan.
5. **Pengiriman Internasional & Multi-Mata Uang:** v1 fokus 100% pasar Indonesia (`IDR` & logistik domestik).
6. **Sinkronisasi Stok Otomatis ke Marketplace (*Omnichannel Sync*) & Retur Otomatis:** Web menggunakan kuota stok khusus (*dedicated stock*).

---

## 3. User Roles & User Stories

1. **Guest (Pengunjung Belum Login)**
   * *"Sebagai Guest, saya ingin melihat tampilan editorial koleksi perdana, poster upcoming drop, dan menyaring katalog berdasarkan kategori serta cuttingan agar saya yakin memilih potongan yang pas sebelum membeli."*
   * *"Sebagai Guest, saya ingin menambahkan produk ke keranjang lebih dulu sebelum diminta login agar eksplorasi belanja tidak terhambat."*
2. **Customer (Pembeli Terautentikasi)**
   * *"Sebagai Customer, saya ingin mengikuti countdown rilis produk baru agar berkesempatan meraih diskon 50% sebagai salah satu dari 3 pembeli tercepat."*
   * *"Sebagai Customer, saya ingin menyimpan alamat pengiriman dan langsung melihat tarif ongkir berbagai kurir agar total biaya transparan sebelum membayar."*
   * *"Sebagai Customer, saya ingin membayar via QRIS/Virtual Account dengan jaminan stok terkunci, bisa membatalkan pesanan yang belum dibayar jika lupa menambah barang, dan memantau perjalanan paket secara langsung di halaman profil."*
3. **Admin (Pemilik Brand PUMVE)**
   * *"Sebagai Admin, saya ingin mengelola produk, foto, tipe cuttingan, stok tiap ukuran, serta jadwal Drop Campaign beserta posternya secara mandiri."*
   * *"Sebagai Admin, saya ingin memantau pesanan lunas, memperbarui status pengemasan, dan menginput nomor resi agar pembeli otomatis mendapatkan pelacakan paket."*

---

## 4. Functional Requirements (`FR-001` – `FR-013`)

| ID | Modul | Nama Fitur | Aturan Bisnis & Batasan Inti |
| :--- | :--- | :--- | :--- |
| **`FR-001`** | Showcase | Editorial Homepage & Poster Promo / *Upcoming* | Menampilkan hero *editorial*, kategori unggulan, banner promo, dan poster *Upcoming Launch* dengan tanggal rilis aktif dari Admin. |
| **`FR-002`** | Katalog | Katalog Produk, Pencarian & Filter | Daftar produk terpaginasi dengan pencarian teks, filter kategori, filter *cuttingan* (`BOXY`, `OVERSIZED`, `REGULAR`, `BAGGY`), filter ukuran, pengurutan, dan badge `SOLD OUT` bila seluruh varian berstok 0. |
| **`FR-003`** | Katalog | Detail Produk (PDP) & Pemilih Varian | Galeri foto, detail bahan/grafis, *Size Chart*, pemilih varian (ukuran/warna) dengan stok aktual per SKU; tombol *Add to Cart* nonaktif jika stok varian = 0. |
| **`FR-004`** | Akun | Registrasi, Login & Manajemen Sesi | Daftar/login menggunakan email + password terenkripsi (*bcrypt/argon2id*) dengan sesi *Access Token* JWT. |
| **`FR-005`** | Akun | Profil & Buku Alamat Pengiriman | Ubah profil dasar dan CRUD alamat pengiriman terhubung dengan `biteship_area_id`, kode pos 5 digit, dan penanda alamat utama (`is_primary`). |
| **`FR-006`** | Akun | Riwayat Pesanan, *Live Tracking*, *Self-Cancel* & CS WA | Menampilkan daftar & detail pesanan pribadi (`PENDING_PAYMENT`, `PAID`, `PACKED`, `SHIPPED`, `DELIVERED`, `CANCELLED`), linimasa pelacakan paket via Biteship, tombol **Batalkan Pesanan** selama `PENDING_PAYMENT`, serta tombol **Hubungi CS via WhatsApp** dengan pesan bawaan berisi `orderCode`. |
| **`FR-007`** | Transaksi | Keranjang Belanja (*Shopping Bag*) & *Guest Sync* | Mendukung keranjang lokal (*Guest*) yang otomatis digabung saat login dengan penyesuaian batas stok aktual; mendukung ubah kuantitas dan hapus item. |
| **`FR-008`** | Transaksi | Kalkulasi Ongkir Real-Time (Biteship) | Menghitung total berat keranjang dan memanggil API Biteship berdasarkan alamat tujuan untuk menampilkan layanan kurir, estimasi hari, dan tarif `IDR`. |
| **`FR-009`** | Transaksi | Checkout & Penguncian Stok Atomik | Memvalidasi stok varian dengan *row-level lock* (`SELECT ... FOR UPDATE`), mendukung `Idempotency-Key`, membuat order `PENDING_PAYMENT`, dan menahan stok selama **30 menit** (reguler) atau **15 menit** (pesanan dengan promo *first-drop*). |
| **`FR-010`** | Transaksi | Pembayaran Midtrans Snap, Webhook & *Auto-Expire* | Menerbitkan `snapToken` Midtrans; status berubah ke `PAID` hanya melalui verifikasi *webhook* `SHA-512` (idempoten) disertai email konfirmasi lunas; order melewati `expires_at` otomatis menjadi `CANCELLED` oleh *worker* Go dan stok/kuota promo dikembalikan. |
| **`FR-011`** | Admin | Manajemen Produk, Cutting, Stok & *Drop Campaign* | Khusus role `ADMIN`: CRUD produk, gambar, tipe *cuttingan*, berat (gram), varian SKU & stok, banner editorial, serta *Drop Campaign* (poster, waktu rilis, produk terkait, diskon 50%, kuota 3 tercepat). |
| **`FR-012`** | Admin | Manajemen Pesanan & Input Resi | Khusus role `ADMIN`: melihat & memfilter semua pesanan, memproses transisi status sah (`PAID → PACKED → SHIPPED → DELIVERED`), dan wajib mengisi nomor resi + kurir saat mengubah ke `SHIPPED`. |
| **`FR-013`** | Showcase | *First-Drop Launch Page* & Promo 3 Tercepat 50% | Halaman khusus peluncuran dengan poster kampanye, *countdown* mengacu waktu server Go, indikator sisa kuota promo (`remainingQuota`), serta penerapan otomatis diskon 50% maksimal **1 pcs** item koleksi *drop* per akun bagi **3 pembeli tercepat** saat checkout. |

### 4.1 High-Level User Flows
* **Alur Pembeli (Discovery → Delivered):** Homepage (`FR-001`) / Drop Page (`FR-013`) → Katalog (`FR-002`) → PDP (`FR-003`) → Keranjang (`FR-007`) → Login/Register (`FR-004`) → Checkout & Cek Ongkir (`FR-005`, `FR-008`, `FR-009`) → Bayar Midtrans Snap (`FR-010`) → Konfirmasi Sukses & Email → Pantau *Live Tracking* / CS WA di Profil (`FR-006`).
* **Alur Batal Mandiri (*Self-Cancel*):** Pembeli lupa menambah barang saat `PENDING_PAYMENT` → Klik **Batalkan Pesanan** di detail order (`FR-006`) → Server membatalkan transaksi Midtrans, mengubah order ke `CANCELLED`, langsung mengembalikan stok & kuota promo → Pembeli lanjut belanja ulang.
* **Alur Operasional Admin:** Login Admin → Rilis Produk/Drop Campaign (`FR-011`) → Terima order `PAID` → Ubah ke `PACKED` → Kirim & input resi (`SHIPPED`) → Selesai (`DELIVERED`) (`FR-012`).

---

## 5. Acceptance Criteria (`Given–When–Then`) & Edge Cases

### 5.1 Acceptance Criteria Utama
* **`FR-001`:** **Given** ada minimal 1 hero *editorial* aktif dan 1 poster *Upcoming Drop* terpublikasi; **When** pengguna membuka `/`; **Then** API merespons `200 OK`, menampilkan hero, kategori unggulan, dan kartu poster *upcoming* beserta tanggal rilis yang dapat diklik menuju katalog/halaman *drop*.
* **`FR-002`:** **Given** katalog memuat berbagai kategori, *cuttingan*, dan ukuran; **When** pengguna memfilter kategori + *cuttingan* + ukuran dan mengurutkan harga; **Then** API merespons `200 OK` dengan data terpaginasi yang cocok 100% dan menampilkan badge `SOLD OUT` pada produk berstok total `0`.
* **`FR-003`:** **Given** produk memiliki varian `M` (stok 5) dan `L` (stok 0); **When** pengguna memilih `L`; **Then** tombol *Add to Cart* nonaktif dan bertanda habis. Saat memilih `M`, tombol aktif, *Size Chart* dapat dibuka, dan batas kuantitas maksimal 5 pcs.
* **`FR-004`:** **Given** email belum terdaftar; **When** pengguna mengirim form registrasi valid (password >= 8 karakter); **Then** server menyimpan password ter-*hash* dan mengembalikan `201 Created` beserta JWT. Email duplikat ditolak dengan `409 Conflict`.
* **`FR-005`:** **Given** `Customer` login menambah alamat baru dengan `isPrimary = true`, `biteshipAreaId` valid, dan kode pos 5 digit; **When** form dikirim; **Then** server mengembalikan `201 Created` dan otomatis menonaktifkan status `isPrimary` pada alamat utama lama.
* **`FR-006` (Tracking & Self-Cancel):**
  * **Given** pesanan milik `Customer` berstatus `SHIPPED` dan memiliki nomor resi; **When** `Customer` membuka detail pesanan; **Then** sistem menampilkan linimasa perjalanan paket dari Biteship dan tombol CS WhatsApp dengan pre-filled text berisi `orderCode`.
  * **Given** pesanan milik `Customer` berstatus `PENDING_PAYMENT`; **When** `Customer` menekan **Batalkan Pesanan** dan mengonfirmasi; **Then** server membatalkan tagihan di Midtrans, mengubah status ke `CANCELLED`, mengembalikan stok SKU serta slot promo (jika ada), dan merespons `200 OK`. Jika status sudah `PAID`/`PACKED`, API menolak dengan `409 Conflict`.
* **`FR-007`:** **Given** `Guest` menyimpan 2 pcs varian `X` (stok tersedia = 3) di browser lalu login ke akun yang sudah memiliki 2 pcs varian `X`; **When** login berhasil; **Then** sistem menggabungkan keranjang, menyesuaikan kuantitas `X` menjadi maksimal `3 pcs`, menampilkan notifikasi penyesuaian, dan membersihkan *localStorage*.
* **`FR-008`:** **Given** keranjang berbobot 600g dan alamat tujuan valid dipilih; **When** `POST /shipping/rates` dipanggil; **Then** server mengembalikan `200 OK` berisi daftar kurir Biteship, tarif `IDR`, dan estimasi hari, serta UI menghitung ulang total bayar (`subtotal - discountAmount + shippingCost`).
* **`FR-009`:** **Given** alamat dan kurir terpilih serta stok SKU cukup; **When** `Customer` mengirim `POST /orders` dengan `Idempotency-Key`; **Then** server mengunci baris stok via `SELECT ... FOR UPDATE`, mengurangi stok atomik, membuat order `PENDING_PAYMENT` dengan `expiresAt` (`+30 menit` reguler / `+15 menit` promo *drop*), mengosongkan keranjang, dan mengembalikan `201 Created` beserta `snapToken`.
* **`FR-010`:**
  * **Given** Midtrans mengirim *webhook* `settlement`/`capture`; **When** server memverifikasi `signature_key` (`SHA-512`); **Then** jika valid status berubah menjadi `PAID` (idempoten), email konfirmasi dikirim, dan server membalas `200 OK`. Jika *signature* tidak valid, tolak dengan `401 Unauthorized`.
  * **Given** order `PENDING_PAYMENT` melewati `expiresAt`; **When** *worker* Go atau webhook `expire` berjalan; **Then** order menjadi `CANCELLED`, stok SKU dan slot kuota promo dikembalikan otomatis.
* **`FR-011`:** **Given** pengguna ber-role `ADMIN`; **When** Admin membuat produk lengkap (kategori, *cuttingan*, berat > 0, harga > 0, >= 1 foto, >= 1 varian) atau *Drop Campaign* (poster, jadwal rilis, produk, kuota = 3, diskon = 50%); **Then** server menyimpan data dan mengembalikan `201 Created`.
* **`FR-012`:** **Given** `ADMIN` membuka order `PAID`; **When** mengubah status bertahap `PAID → PACKED → SHIPPED` (disertai nomor resi + kurir) `→ DELIVERED`; **Then** server memvalidasi transisi dan merespons `200 OK`. Perubahan ke `SHIPPED` tanpa resi ditolak dengan `422 Unprocessable Entity`.
* **`FR-013`:**
  * **Given** *Drop Campaign* berstatus `UPCOMING` (waktu server `< launchAt`), walau jam perangkat user dimajukan; **When** user membuka `/drops/:slug` atau menembak API checkout; **Then** timer mengacu waktu server, tombol terkunci, dan panggilan paksa ditolak dengan `403 Forbidden`.
  * **Given** waktu server `>= launchAt`, `remainingQuota > 0`, dan akun belum pernah klaim *campaign* ini; **When** checkout berisi produk koleksi *drop*; **Then** server mengurangi `remainingQuota` secara atomik, memotong diskon 50% pada maksimal **1 pcs** item *drop*, mengunci slot selama **15 menit**, dan mengembalikan `201 Created`. Jika `remainingQuota = 0` atau akun sudah pernah klaim, transaksi tetap bisa berjalan dengan harga normal.

### 5.2 Matriks Edge Cases & Error States Wajib

| Kondisi | Skenario | HTTP Status | Perilaku Sistem & UI Wajib |
| :--- | :--- | :--- | :--- |
| **Empty State** | Pencarian/filter 0 hasil; keranjang/alamat/order kosong; tidak ada *Upcoming Drop*. | `200 OK` (`[]`) | Tampilkan status kosong informatif + CTA pemulihan (*Reset Filter*, *Jelajahi Koleksi*, *Tambah Alamat*). |
| **Validasi Input** | Email invalid, password < 8 karakter, kode pos != 5 digit, qty `<= 0`, berat/harga negatif, `SHIPPED` tanpa resi. | `422 Unprocessable Entity` | Kembalikan detail per-field di `errors`; UI tampilkan *inline error* tanpa menghapus input valid. |
| **Race Condition / Konflik** | Banyak user klik bayar serentak pada stok terakhir atau 1 slot terakhir diskon 50%. | `409 Conflict` | *Row-level lock* meloloskan 1 transaksi pertama; lainnya di-*rollback* utuh (0 stok minus). UI beri opsi lanjut harga normal bila hanya kuota promo yang habis. |
| **Akses & Sesi** | JWT kedaluwarsa; `Customer` mengakses `/admin/*` atau order milik user lain. | `401` / `403` | `401`: redirect ke login dengan *return URL*. `403`: tolak di server & tampilkan halaman akses ditolak. |
| **Timeout Pihak Ketiga** | Biteship timeout saat cek ongkir, Midtrans gagal menerbitkan token, atau koneksi terputus. | `502` / `504` | Rollback transaksi DB jika Midtrans gagal (stok tidak tertahan); UI sediakan tombol **Coba Lagi** tanpa menghapus isi keranjang/form. |
| **Double Submit** | User klik *Bayar Sekarang* berulang saat jaringan lambat. | `200` / `409` | Tombol langsung *loading/disabled*; backend memproses `Idempotency-Key` agar tidak muncul tagihan ganda. |

---

## 6. System Contract

### 6.1 Data Model — ERD (PostgreSQL `snake_case`)
Seluruh tabel wajib menyertakan kolom standar `id`, `created_at`, dan `updated_at`.

| Tabel | Kolom Inti (`snake_case`) | Relasi, Constraint & Indeks |
| :--- | :--- | :--- |
| `users` | `id`, `full_name`, `email`, `password_hash`, `phone`, `role` (`CUSTOMER`\|`ADMIN`), `created_at`, `updated_at` | `UNIQUE(email)` |
| `user_addresses` | `id`, `user_id (FK)`, `recipient_name`, `phone`, `province_name`, `city_name`, `district_name`, `postal_code`, `biteship_area_id`, `address_detail`, `is_primary`, `created_at`, `updated_at` | `N:1` → `users`; `INDEX(user_id)` |
| `categories` | `id`, `name`, `slug`, `image_url`, `sort_order`, `created_at`, `updated_at` | `UNIQUE(slug)` |
| `products` | `id`, `category_id (FK)`, `name`, `slug`, `description`, `cutting_type` (`BOXY`\|`OVERSIZED`\|`REGULAR`\|`BAGGY`), `material_info`, `size_chart_json`, `base_price`, `weight_gram`, `is_active`, `created_at`, `updated_at` | `N:1` → `categories`; `UNIQUE(slug)`; `INDEX(category_id, cutting_type, is_active)` |
| `product_images` | `id`, `product_id (FK)`, `image_url`, `alt_text`, `is_primary`, `sort_order`, `created_at`, `updated_at` | `N:1` → `products`; `INDEX(product_id)` |
| `product_variants` | `id`, `product_id (FK)`, `sku_code`, `size`, `color_name`, `price_override`, `stock_qty` (`CHECK >= 0`), `created_at`, `updated_at` | `N:1` → `products`; `UNIQUE(sku_code)`; dikunci via `SELECT ... FOR UPDATE` |
| `editorial_banners` | `id`, `title`, `subtitle`, `image_desktop_url`, `image_mobile_url`, `cta_label`, `cta_url`, `banner_type` (`HERO`\|`PROMO`\|`UPCOMING`), `sort_order`, `is_active`, `created_at`, `updated_at` | `INDEX(banner_type, is_active, sort_order)` |
| `drop_campaigns` | `id`, `title`, `slug`, `poster_url`, `banner_url`, `description`, `launch_at`, `ends_at`, `discount_percent`, `max_quota`, `remaining_quota` (`CHECK >= 0`), `max_qty_per_user`, `is_active`, `created_at`, `updated_at` | `UNIQUE(slug)`; `INDEX(is_active, launch_at)` |
| `drop_campaign_products` | `id`, `drop_campaign_id (FK)`, `product_id (FK)`, `created_at`, `updated_at` | `N:M` (`drop_campaigns` ↔ `products`); `UNIQUE(drop_campaign_id, product_id)` |
| `carts` | `id`, `user_id (FK)`, `created_at`, `updated_at` | `1:1` → `users`; `UNIQUE(user_id)` |
| `cart_items` | `id`, `cart_id (FK)`, `product_variant_id (FK)`, `quantity` (`CHECK > 0`), `created_at`, `updated_at` | `N:1` → `carts`, `product_variants`; `UNIQUE(cart_id, product_variant_id)` |
| `orders` | `id`, `order_code`, `user_id (FK)`, `drop_campaign_id (FK, nullable)`, `idempotency_key`, `status`, `subtotal_amount`, `discount_amount`, `shipping_cost`, `total_amount`, `courier_company`, `courier_service`, `tracking_number`, `shipping_address_snapshot` (JSONB), `midtrans_snap_token`, `midtrans_redirect_url`, `expires_at`, `paid_at`, `cancelled_at`, `created_at`, `updated_at` | `UNIQUE(order_code)`, `UNIQUE(idempotency_key)`; Partial Unique Index `(user_id, drop_campaign_id) WHERE drop_campaign_id IS NOT NULL AND status != 'CANCELLED'`; `INDEX(status, expires_at)` |
| `order_items` | `id`, `order_id (FK)`, `product_variant_id (FK)`, `product_name_snapshot`, `variant_label_snapshot`, `unit_price`, `discount_amount`, `quantity`, `weight_gram_snapshot`, `created_at`, `updated_at` | `N:1` → `orders`, `product_variants` |
| `payment_logs` | `id`, `order_id (FK)`, `midtrans_transaction_id`, `payment_type`, `transaction_status`, `raw_payload` (JSONB), `created_at`, `updated_at` | `N:1` → `orders`; audit trail callback Midtrans |

### 6.2 API Contract (REST JSON — `camelCase`, Base Path `/api/v1`)
**Uniform JSON Envelope:** `{ "success": boolean, "message": string, "data": any, "errors": any }`

| Method & Path | Auth | Request Inti | Success | Error |
| :--- | :--- | :--- | :--- | :--- |
| `POST /auth/register` | Public | `{ fullName, email, password, phone }` | `201` | `409`, `422` |
| `POST /auth/login` | Public | `{ email, password }` | `200` | `401`, `422` |
| `GET /home` | Public | — | `200` | `500` |
| `GET /drops/:slug` | Public | — | `200` (`serverTime`, `remainingQuota`, produk) | `404` |
| `GET /products` | Public | Query: `q`, `category`, `cutting`, `size`, `sort`, `page`, `limit` | `200` | `422` |
| `GET /products/:slug` | Public | — | `200` | `404` |
| `GET/POST/PATCH/DELETE /me/addresses(/:id)` | Customer | `{ recipientName, phone, biteshipAreaId, postalCode, addressDetail, isPrimary }` | `200`/`201` | `401`, `404`, `422` |
| `GET/POST/PATCH/DELETE /cart(/items/:id)` & `POST /cart/sync` | Customer | `{ productVariantId, quantity }` / `{ items: [...] }` | `200`/`201` | `401`, `409`, `422` |
| `POST /shipping/rates` | Customer | `{ addressId }` | `200` | `401`, `422`, `502` |
| `POST /orders` | Customer | Header `Idempotency-Key`; `{ addressId, courierCompany, courierService, dropCampaignId? }` | `201` | `401`, `403`, `409`, `422`, `502` |
| `GET /orders`, `GET /orders/:orderCode`, `POST /orders/:orderCode/cancel`, `GET /orders/:orderCode/tracking` | Customer | Verifikasi kepemilikan `userId` | `200` | `401`, `403`, `404`, `409` |
| `POST /webhooks/midtrans` | Midtrans Sig | Payload resmi Midtrans + `signature_key` | `200` | `401`, `404` |
| `POST/PATCH /admin/products(/:id)` & `/admin/drops(/:id)` | Admin | Data produk/varian/stok & *Drop Campaign* | `200`/`201` | `401`, `403`, `422` |
| `GET /admin/orders` & `PATCH /admin/orders/:orderCode/status` | Admin | `{ status, trackingNumber?, courierCompany? }` | `200` | `401`, `403`, `409`, `422` |

#### Contoh Payload Inti (`POST /api/v1/orders`)
```json
// Request
{
  "addressId": "addr-8b91e2",
  "courierCompany": "jne",
  "courierService": "reg",
  "dropCampaignId": "drop-001"
}

// Response 201 Created
{
  "success": true,
  "message": "Pesanan berhasil dibuat. Slot diskon 50% First-Drop berhasil diamankan selama 15 menit.",
  "data": {
    "orderCode": "PMV-20261215-0001",
    "status": "PENDING_PAYMENT",
    "promoApplied": true,
    "subtotalAmount": 280000,
    "discountAmount": 140000,
    "shippingCost": 18000,
    "totalAmount": 158000,
    "expiresAt": "2026-12-15T08:45:00Z",
    "payment": {
      "snapToken": "a1b2c3d4-snap-token-midtrans",
      "redirectUrl": "[https://app.sandbox.midtrans.com/snap/v4/redirection/a1b2c3d4](https://app.sandbox.midtrans.com/snap/v4/redirection/a1b2c3d4)"
    }
  },
  "errors": null
}

// Response 409 Conflict (Kuota Promo Habis)
{
  "success": false,
  "message": "Kuota diskon 50% untuk 3 pembeli tercepat baru saja penuh.",
  "data": {
    "errorCode": "DROP_QUOTA_EXHAUSTED",
    "canContinueNormalPrice": true
  },
  "errors": null
}