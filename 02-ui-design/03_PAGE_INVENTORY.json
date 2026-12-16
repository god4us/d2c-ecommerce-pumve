{
  "$schema": "pumve/page-inventory/v2",
  "project": {
    "id": "PRJ-01",
    "name": "PUMVE — Official D2C E-Commerce Web App",
    "prdVersion": "Locked v1.0",
    "viewports": {
      "desktop": { "width": 1440, "height": 900, "containerMax": 1280 },
      "mobile": { "width": 390, "height": 844, "safeTop": 47, "safeBottom": 34 }
    },
    "architectureDecisions": [
      {
        "id": "ADR-006",
        "title": "Catalog Filter Gender/Unisex & Cutting Tag Preservation",
        "decision": "Mengubah grup filter utama katalog (W003, M003, OV02) menjadi Gender (Semua, Unisex, Pria, Wanita) sesuai kebutuhan eksplorasi streetwear uniseks, sementara label cutting (BOXY, OVERSIZED, REGULAR, BAGGY) dipertahankan sebagai spesifikasi kartu produk & halaman PDP (W004/M004)."
      }
    ]
  },
  "splashFrames": [
    { "id": "P000a", "name": "Splash Initial (Obsidian + Puma Offset)", "viewport": "390x844" },
    { "id": "P000b", "name": "Splash Puma Leap (Smart Animate)", "viewport": "390x844" },
    { "id": "P000c", "name": "Splash Brand Lockup + Caption", "viewport": "390x844" },
    { "id": "P000d", "name": "Splash Hold & Dissolve to M001", "viewport": "390x844" }
  ],
  "screens": [
    {
      "desktopId": "W001",
      "mobileId": "M001",
      "route": "/",
      "name": "Editorial Homepage & Upcoming Drop Showcase",
      "group": "Storefront & Drop",
      "roles": ["GUEST", "CUSTOMER"],
      "frRefs": ["FR-001", "FR-013"]
    },
    {
      "desktopId": "W002",
      "mobileId": "M002",
      "route": "/drops/[slug]",
      "name": "First-Drop Launch Page (Server Countdown & 3 Tercepat 50%)",
      "group": "Storefront & Drop",
      "roles": ["GUEST", "CUSTOMER"],
      "frRefs": ["FR-013", "FR-003"]
    },
    {
      "desktopId": "W003",
      "mobileId": "M003",
      "route": "/catalog",
      "name": "Catalog, Search & Gender Filter (Semua / Unisex / Pria / Wanita)",
      "group": "Katalog & Produk",
      "roles": ["GUEST", "CUSTOMER"],
      "frRefs": ["FR-002"]
    },
    {
      "desktopId": "W004",
      "mobileId": "M004",
      "route": "/products/[slug]",
      "name": "Product Detail Page (PDP) & SKU Selector",
      "group": "Katalog & Produk",
      "roles": ["GUEST", "CUSTOMER"],
      "frRefs": ["FR-003", "FR-007"]
    },
    {
      "desktopId": "W005",
      "mobileId": "M005",
      "route": "/register",
      "name": "Authentication — Register Mode & Guest Cart Merge",
      "group": "Akun & Pesanan",
      "roles": ["GUEST"],
      "frRefs": ["FR-004", "FR-007"]
    },
    {
      "desktopId": "W006",
      "mobileId": "M006",
      "route": "/checkout",
      "name": "Checkout, Biteship Shipping & Atomic Stock Lock",
      "group": "Transaksi & Pembayaran",
      "roles": ["CUSTOMER"],
      "frRefs": ["FR-005", "FR-008", "FR-009", "FR-013"]
    },
    {
      "desktopId": "W007",
      "mobileId": "M016",
      "route": "/orders/[orderCode]?state=pending",
      "name": "Order Detail (PENDING_PAYMENT Countdown 15m + Self-Cancel)",
      "group": "Akun & Pesanan",
      "roles": ["CUSTOMER"],
      "frRefs": ["FR-006", "FR-009", "FR-010"]
    },
    {
      "desktopId": "W008",
      "mobileId": "M008",
      "route": "/account",
      "name": "Customer Account Dashboard — Riwayat Pesanan",
      "group": "Akun & Pesanan",
      "roles": ["CUSTOMER"],
      "frRefs": ["FR-005", "FR-006"]
    },
    {
      "desktopId": "W009",
      "mobileId": "M009",
      "route": "/403-404",
      "name": "System Guard & Not Found State",
      "group": "System & Edge Cases",
      "roles": ["GUEST", "CUSTOMER"],
      "frRefs": ["FR-002", "FR-006"]
    },
    {
      "desktopId": "W010",
      "mobileId": "M010",
      "route": "/admin/products",
      "name": "Admin — Manajemen Produk, Cutting & Stok SKU",
      "group": "Admin Panel (Tier 3)",
      "roles": ["ADMIN"],
      "frRefs": ["FR-011"]
    },
    {
      "desktopId": "W011",
      "mobileId": "M011",
      "route": "/admin/drops",
      "name": "Admin — Manajemen First-Drop Campaign & Banner",
      "group": "Admin Panel (Tier 3)",
      "roles": ["ADMIN"],
      "frRefs": ["FR-001", "FR-011", "FR-013"]
    },
    {
      "desktopId": "W012",
      "mobileId": "M012",
      "route": "/admin/orders",
      "name": "Admin — Manajemen Pesanan & Input Resi",
      "group": "Admin Panel (Tier 3)",
      "roles": ["ADMIN"],
      "frRefs": ["FR-012"]
    },
    {
      "desktopId": "W013",
      "mobileId": "M013",
      "route": "/lookbook",
      "name": "Editorial Lookbook Chapter 01 (Shop-the-Look)",
      "group": "Storefront & Drop",
      "roles": ["GUEST", "CUSTOMER"],
      "frRefs": ["FR-001", "FR-003"]
    },
    {
      "desktopId": "W014",
      "mobileId": "M014",
      "route": "/login",
      "name": "Authentication — Login Mode (Masuk)",
      "group": "Akun & Pesanan",
      "roles": ["GUEST"],
      "frRefs": ["FR-004", "FR-007"]
    },
    {
      "desktopId": "W015",
      "mobileId": "M015",
      "route": "/orders/[orderCode]/success",
      "name": "Order Confirmation (PAID Sukses)",
      "group": "Transaksi & Pembayaran",
      "roles": ["CUSTOMER"],
      "frRefs": ["FR-010"]
    },
    {
      "desktopId": "W016",
      "mobileId": "M007",
      "route": "/orders/[orderCode]?state=shipped",
      "name": "Order Detail (SHIPPED Live Tracking Biteship + CS WA)",
      "group": "Akun & Pesanan",
      "roles": ["CUSTOMER"],
      "frRefs": ["FR-006"]
    },
    {
      "desktopId": "W017",
      "mobileId": "M017",
      "route": "/account/addresses",
      "name": "Customer Account Dashboard — Buku Alamat Biteship",
      "group": "Akun & Pesanan",
      "roles": ["CUSTOMER"],
      "frRefs": ["FR-005"]
    },
    {
      "desktopId": "W018",
      "mobileId": "M018",
      "route": "/account/profile",
      "name": "Customer Account Dashboard — Profil & Keluar",
      "group": "Akun & Pesanan",
      "roles": ["CUSTOMER"],
      "frRefs": ["FR-004", "FR-005"]
    }
  ],
  "overlays": [
    { "id": "OV01", "name": "Shopping Bag Slide-Over Drawer", "type": "right_drawer", "frRefs": ["FR-007"] },
    { "id": "OV02", "name": "Catalog Filter & Gender Sheet (Mobile)", "type": "bottom_sheet", "frRefs": ["FR-002"] },
    { "id": "OV03", "name": "Product Size Chart & Cutting Fit Guide Modal", "type": "center_modal", "frRefs": ["FR-003"] },
    { "id": "OV04", "name": "Address Form Modal (Biteship Area Autocomplete)", "type": "center_modal", "frRefs": ["FR-005"] },
    { "id": "OV05", "name": "Self-Cancel Order Confirmation Dialog", "type": "center_modal", "frRefs": ["FR-006", "FR-010"] },
    { "id": "OV06", "name": "Midtrans Snap Payment Gateway Modal", "type": "center_modal", "frRefs": ["FR-010"] },
    { "id": "OV07", "name": "Checkout Race Condition / Quota Exhausted Modal (409)", "type": "center_modal", "frRefs": ["FR-009", "FR-013"] },
    { "id": "OV08", "name": "Admin Product & SKU Variant Drawer", "type": "right_drawer", "frRefs": ["FR-011"] },
    { "id": "OV09", "name": "Admin Order Status & Resi Input Modal", "type": "center_modal", "frRefs": ["FR-012"] },
    { "id": "OV10", "name": "Global Search Overlay & Quick Product Jump", "type": "top_modal", "frRefs": ["FR-002"] },
    { "id": "OV11", "name": "Mobile Navigation Drawer (OV11_M)", "type": "left_drawer", "frRefs": ["FR-001"] },
    { "id": "OV12", "name": "Shipping, Returns & WhatsApp CS Info Modal", "type": "center_modal", "frRefs": ["FR-006", "FR-008"] },
    { "id": "OV13", "name": "Admin Create / Edit Drop Campaign Drawer", "type": "right_drawer", "frRefs": ["FR-011", "FR-013"] }
  ]
}
