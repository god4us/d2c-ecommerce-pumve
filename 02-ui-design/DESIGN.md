# DESIGN.md — PUMVE Visual System & Anti-Slop Guardrails

## 1. Visual Direction: Zara.id Editorial + Streetwear Precision
PUMVE memadukan **ruang napas editorial luas dan tipografi tegas ala Zara.id** dengan **struktur transaksi bersih ber-kontras monokrom**:
- **Storefront & Lookbook (`W001–W004`, `M001–M004`):** Kanvas putih bersih (`#FFFFFF`), fotografi *portrait* rasio `3:4` tanpa sudut melengkung (`radius.none = 0px`), border tipis `1px solid #E5E4E0`, serta penekanan eksplisit pada tipe *cutting* (`BOXY`, `OVERSIZED`, `REGULAR`, `BAGGY`) dan status stok (`SOLD OUT`).
- **First-Drop Launch (`W002`, `M002`):** Blok kampanye gelap (`#0A0A0A`) dengan teks *warm alabaster* (`#F4F2ED`), stempel kapsul `BRAND-03`, *server-synced countdown* (`JetBrains Mono tabular-nums`), dan meteran kuota transparan **3 Tercepat Diskon 50% (Maks. 1 pcs/akun)**.
- **Checkout, Akun & Admin (`W006–W012`, `M006–M012`):** Kartu terstruktur ber-border `1px` dengan sudut tajam terkendali (`radius.sharp = 2px` untuk tombol/badge, `radius.control = 4px` untuk input form), menjaga kecepatan pemindaian tarif ongkir Biteship, nomor resi, dan tabel stok SKU.

## 2. Typography & Accessibility Rules (`NFR-004`)
1. **3 Font Kanonis Google Fonts:** `Syne` (Display/Editorial), `Plus Jakarta Sans` (UI/Body), `JetBrains Mono` (Countdown, Order Code, SKU, Resi).
2. **Minimum Font Size Floor:** Seluruh teks UI, label *uppercase*, dan *badge* wajib **`>= 12px`**. Dilarang memakai `10px` atau `11px`.
3. **Tabular Numerals:** Semua harga (`Rp 496.000`), estimasi ongkir, stok SKU, dan *countdown timer* wajib mengaktifkan `tabular-nums` agar angka tidak bergeser saat berubah.
4. **WCAG 2.1 Level AA:** Seluruh teks utama (`#0A0A0A` di atas `#FFFFFF`, dan `#F4F2ED` di atas `#0A0A0A`) memiliki rasio kontras `> 17:1`. Warna semantik (`success`, `warning`, `danger`, `info`) hanya dipakai pada *status badge*, *inline validation*, dan *tracking step* dengan kontras `>= 7:1`.

## 3. Strict Anti-Slop & PRD Scope Guardrails
- **Dilarang** menggunakan gradasi warna, warna neon/ungu klise, atau *drop shadow* tebal pada kartu produk.
- **Dilarang** menggunakan emoji di elemen UI mana pun — gunakan ikon *stroke* `1.5px` seragam (`Lucide` / vektor kustom).
- **Dilarang** menggunakan teks *placeholder* `Lorem Ipsum` — gunakan data fashion lokal PUMVE yang realistis (contoh: *PUMVE Panthera Boxy Heavyweight Tee — 280gsm*, *PUMVE Obsidian Baggy Cargo Pants*, kode order `PMV-20261215-0001`).
- **Dilarang** menambahkan fitur di luar `PRD.md v1.0`: **tidak ada** ikon *wishlist/heart* di kartu produk, **tidak ada** input kode voucher manual, **tidak ada** *rating/bintang*, dan **tidak ada** widget *live chat* mengambang (diganti tombol kontekstual **Hubungi CS via WhatsApp**).