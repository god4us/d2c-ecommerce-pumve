# PUMVE — Official D2C Streetwear E-Commerce Platform

[![Live Storefront](https://img.shields.io/badge/Live%20Storefront-Vercel-0A0A0A?style=for-the-badge&logo=vercel&logoColor=F4F2ED)](https://d2c-ecommerce-pumve.vercel.app)
[![REST API Health](https://img.shields.io/badge/REST%20API-Railway-0A0A0A?style=for-the-badge&logo=railway&logoColor=F4F2ED)](https://d2c-ecommerce-pumve.up.railway.app/api/v1/health)
[![Next.js App Router](https://img.shields.io/badge/Next.js-App%20Router-141414?style=flat-square&logo=nextdotjs&logoColor=F4F2ED)](03-dev/frontend/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-141414?style=flat-square&logo=typescript&logoColor=F4F2ED)](03-dev/frontend/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-141414?style=flat-square&logo=tailwindcss&logoColor=F4F2ED)](03-dev/frontend/)
[![Go](https://img.shields.io/badge/Go-REST%20API-141414?style=flat-square&logo=go&logoColor=F4F2ED)](03-dev/backend/)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL%2017-Supabase%20%2B%20RLS-141414?style=flat-square&logo=postgresql&logoColor=F4F2ED)](03-dev/backend/internal/database/)
[![Midtrans Snap](https://img.shields.io/badge/Payment-Midtrans%20Snap-141414?style=flat-square)](03-dev/backend/internal/integrations/midtrans/)
[![Biteship](https://img.shields.io/badge/Logistics-Biteship%20API-141414?style=flat-square)](03-dev/backend/internal/integrations/biteship/)
[![Google OAuth 2.0](https://img.shields.io/badge/Auth-Google%20OAuth%202.0%20%2B%20JWT-141414?style=flat-square&logo=google&logoColor=F4F2ED)](03-dev/backend/internal/handlers/auth.go)

Full-stack Direct-to-Consumer (D2C) e-commerce platform built for an Indonesian streetwear brand to eliminate marketplace commissions, showcase editorial lookbooks, and handle high-concurrency *First-Drop* flash launches without overselling. Designed with an editorial monochrome system inspired by luxury fashion storefronts, backed by transactional Go + PostgreSQL concurrency locks, real-time logistics, and automated payment reconciliation.

| Live Environment | Endpoint |
| :--- | :--- |
| **Live Storefront (Vercel)** | https://d2c-ecommerce-pumve.vercel.app |
| **Live REST API Health (Railway)** | https://d2c-ecommerce-pumve.up.railway.app/api/v1/health |

![PUMVE Hero Cover](05-portfolio/01_behance_hero_cover_1400x900.png)

---

## Key Engineering Highlights

- **High-Concurrency First-Drop Engine:** Server-synced campaign lifecycle (`UPCOMING` → `LIVE` → `ENDED`) featuring an atomic promo quota (50% off for the 3 fastest buyers, capped at 1 item per account). Enforced at the database layer via PostgreSQL `SELECT ... FOR UPDATE` row-level locks (`carts` → `product_variants` sorted ascending to prevent deadlocks → `drop_campaigns`), a partial unique index for per-user claims, `Idempotency-Key` anti-double-submit protection, and automatic archive/next-release transitions once ended or sold out.
- **End-to-End Payment & Cart Recovery:** Midtrans Snap payment gateway integration (Virtual Account, QRIS, E-Wallet) with constant-time `SHA-512` webhook signature verification, server-to-server Core API post-payment status synchronization, a `15m` (promo) / `30m` (normal) background order expiration worker, and an idempotent self-cancel flow that atomically restores SKU stock, promo quota, and the buyer's shopping cart items.
- **Real-Time Logistics & Privacy-First Architecture:** Integrated Biteship API for live domestic courier rate calculation and shipment tracking. Origin location data is isolated exclusively on the server and dynamically configurable via the Admin Panel (`/admin/settings` → singleton `store_settings` PostgreSQL table), guaranteeing zero sender address/postal leakage across public API responses or repository history.
- **Security & Dual-Direction RBAC:** Supabase PostgreSQL 17 with Row Level Security (RLS) enabled across public tables, Google OAuth 2.0 + `bcrypt` + JWT authentication, **Strict Admin Preview Lock** (`403` on customer transactional routes when browsing with an `ADMIN` session), MIME-sniffing upload guard (`jpeg`/`png`/`webp`/`jfif`, max `5MB`) to Supabase Storage, brute-force auth rate limiting (`429`), defensive HTTP security headers (`CSP`, `nosniff`, `X-Frame-Options`), and strict server/client input validation.
- **Editorial Design System & Service Layer Isolation:** 100% monochrome editorial UI (`Syne`, `Plus Jakarta Sans`, `JetBrains Mono`, enforced `>= 12px` typography floor, responsive across `375px`–`1440px`) built over a strict centralized Service Layer (`0` direct `fetch()` calls inside UI pages or components) supporting seamless switching between offline mock data and live REST APIs via `NEXT_PUBLIC_USE_MOCK`.

---

## System Architecture & Tech Stack

```mermaid
flowchart LR
    subgraph Client ["Vercel — Next.js App Router (FE)"]
        UI["Editorial Storefront & Admin UI\n(Monochrome Design System)"]
        SL["Centralized Service Layer\n(httpClient.ts + NEXT_PUBLIC_USE_MOCK)"]
        UI --> SL
    end

    subgraph API ["Railway — Go Chi REST API (BE)"]
        MW["CORS + Security Headers +\nRate Limiter + JWT/RBAC"]
        HD["Handlers & Transactional\nOrder/Drop Engine"]
        WK["Background Expire Worker\n(15m/30m Restock & Quota Release)"]
        MW --> HD
    end

    subgraph Data ["Supabase — Managed Data & Media"]
        PG[("PostgreSQL 17 + RLS\n(Row-Level FOR UPDATE Locks)")]
        ST["Supabase Storage Bucket\n(MIME-Verified Media Assets)"]
    end

    subgraph External ["External Integrations"]
        MT["Midtrans Snap & Core API\n(Payments + SHA-512 Webhook)"]
        BS["Biteship API\n(Area Search, Courier Rates & Tracking)"]
        GO["Google OAuth 2.0\n(1-Click Customer/Admin Sign-In)"]
    end

    SL <-->|"REST JSON + HTTPS"| MW
    HD <-->|"pgxpool SQL"| PG
    WK <-->|"Periodic Sweep"| PG
    HD -->|"Service Role / REST"| ST
    HD <-->|"Snap + /v2/status + Webhook"| MT
    HD <-->|"Server-Only Origin"| BS
    HD <-->|"ID Token Verify"| GO
```

| Layer | Technology & Key Capabilities |
| :--- | :--- |
| **Frontend** | Next.js (App Router, TypeScript), Tailwind CSS v4, Context Providers (`Auth`, `Cart`, `Overlay`), Centralized `httpClient` + Domain Services (`NEXT_PUBLIC_USE_MOCK` flag), `lucide-react` |
| **Backend** | Go (`chi/v5`, `pgx/v5`), Layered Auth/RBAC/Rate-Limit/Security-Header Middleware, Transactional `ordersvc` Stock/Quota/Cart Recovery, Async Mailer & Expire Worker |
| **Database & Storage** | PostgreSQL 17 on Supabase (SQL schema migrations + idempotent seed CLI, RLS policies enabled, partial unique promo claim index, `store_settings` singleton), Supabase Storage (`S3`/REST dual-mode + local fallback) |
| **Integrations** | Midtrans Snap & Core API v2 (`SHA-512` webhook + server-to-server status sync), Biteship (area autocomplete, real-time shipping rates, courier tracking), Google OAuth 2.0 (`tokeninfo` verification), WhatsApp CS links |
| **Testing & QA** | Go `go test` integration & concurrency suite (`31` tests + `5` subtests), Playwright/Edge Headless E2E & responsive audits, custom 50-VU load & race runner + Apache JMeter `.jmx` plan, OWASP Top 10 audit script |
| **Deployment** | Frontend on **Vercel**, Backend Go container (`Dockerfile` non-root Alpine + `railway.json`) on **Railway**, PostgreSQL 17 + Media Storage on **Supabase** |

---

## Verified QA, Performance & Security Benchmarks

All metrics below are measured directly from the project's Stage 4 QA suites ([`04-qa-testing/`](04-qa-testing/06_QA_SIGNOFF_REPORT.md)) and Stage 5 release verification runs ([`_agent/CHANGELOG.md`](_agent/CHANGELOG.md)):

| Verification Dimension | Scope & Method | Measured Result | Status |
| :--- | :--- | :--- | :---: |
| **Read API Latency (`NFR-002`)** | 50 concurrent VUs × 12 loops × 5 storefront endpoints (`3,000` requests) | Aggregate **`p95 = 44.04ms`** (`2,211.8 req/s`, max endpoint `p95 = 131.64ms < 300ms`, `0%` error rate) | **PASS** |
| **Concurrency & Race Conditions** | 6 race scenarios (`20` VUs vs `3` First-Drop slots, single-user parallel multi-key checkout, `20` VUs vs `5` stock, idempotency double-submit, parallel self-cancel, cart sync stock cap) | **`0` overselling**, **`0` negative stock/quota**, **`0` duplicate orders** (**`6/6` scenarios PASS**) | **PASS** |
| **Security & Privacy (`NFR-003`)** | 19 OWASP Top 10 vectors (Auth/2-way RBAC/IDOR, JWT tampering, SQLi/XSS, payment tampering, SHA-512 spoofing, upload MIME traversal, brute-force `429`, HTTP headers, `APP_ENV=production` + origin leak scan) | **`19/19` checks PASS (`100%`)**, Supabase RLS enabled, **`0`** sender origin leaks | **PASS** |
| **Live Functional E2E** | Full storefront & admin API journeys (`q1_functional_e2e.mjs`) | **`23/23` test cases PASS** (`TC-007`–`TC-029`) | **PASS** |
| **Responsive UI & Accessibility (`NFR-001`, `NFR-004`, `NFR-006`)** | Edge Headless browser audit across `12` routes × `4` viewports (`375px`, `390px`, `768px`, `1440px`) + static scans | **`48/48` checks PASS**, `0` horizontal overflow, `0` broken images, `>= 12px` computed font floor (`SMALL_FONT_HITS=0`), `0` direct `fetch()` calls, `0` console errors | **PASS** |
| **Backend Automated Tests (`v5.2-R5.1`)** | `go vet ./...` & `go test -count=1 -v ./...` against PostgreSQL 17 & mock Midtrans/Biteship/Google servers | **`0` vet issues**, **`31/31` top-level tests + `5` subtests PASS** across `6` packages | **PASS** |
| **Frontend Production Gate (`v5.2-R5.1`)** | `npm run lint` & `NEXT_PUBLIC_USE_MOCK=false npm run build` | **`0` ESLint errors/warnings**, **`24` static + `3` dynamic routes PASS** | **PASS** |

---

## Visual Showcase Gallery

| Architecture & Product Pillars | Editorial Monochrome Design System |
| :---: | :---: |
| ![Architecture Pillars](05-portfolio/02_behance_architecture_pillars_1400x780.png) | ![Design System](05-portfolio/03_behance_design_system_1400x980.png) |
| *Product architecture bridging zero-commission D2C retail, First-Drop concurrency, logistics, and Admin Ops.* | *56 Native Design Tokens, 11 calm monochrome typographic styles (`>= 12px`), and 13 master components.* |

| First-Drop, Catalog & Lookbook Flow | Checkout, Payment Sync & Admin Tier 3 |
| :---: | :---: |
| ![First-Drop Flow](05-portfolio/04_behance_flow_first_drop_1400x980.png) | ![Checkout and Admin Flow](05-portfolio/05_behance_flow_checkout_admin_1400x980.png) |
| *Server-synced First-Drop experience, editorial catalog filtering, size charts, and lookbook storytelling.* | *Biteship courier rate calculation, Midtrans payment/order recovery, and Tier-3 Admin operations.* |

---

## Repository Structure

```text
pumve/
├── 01-prd-ux/                  # Locked v1.0 Product Requirements Document (PRD.md)
├── 02-ui-design/               # FigCraft design system, design-tokens.json, DESIGN.md & screen inventory
├── 03-dev/
│   ├── backend/                # Go REST API, SQL migrations, seed CLI, integrations & tests
│   ├── frontend/               # Next.js App Router storefront & admin dashboard (TypeScript + Tailwind v4)
│   └── start-dev.ps1           # One-command PowerShell launcher for migrations, seed, BE & FE
├── 04-qa-testing/              # QA Test Plan, E2E/Load/Security runners, JMeter .jmx & QA Sign-Off reports
├── 05-portfolio/               # High-res 2x showcase PNG renders & PORTFOLIO_CARD.md
├── _agent/                     # Engineering changelog (v1.0 through v5.3-FINAL)
└── README.md
```

---

## Local Development Setup

### Prerequisites
- **Go 1.23+**
- **Node.js 20+** & **npm**
- **PostgreSQL 17** (local instance with database `pumve_db` created)

### 1. Configure Environment Variables (Templates Only — Never Commit Real Secrets)

```powershell
# Backend configuration
Copy-Item 03-dev/backend/.env.example 03-dev/backend/.env

# Frontend configuration
Copy-Item 03-dev/frontend/.env.example 03-dev/frontend/.env.local
```

Review `03-dev/backend/.env` and update `DATABASE_URL` and `JWT_SECRET` for your local PostgreSQL instance. By default, `.env.example` uses safe local development placeholder credentials (replacing the real `MIDTRANS_SERVER_KEY` and `BITESHIP_API_KEY` values) so external APIs are automatically simulated cleanly offline, while setting `NEXT_PUBLIC_USE_MOCK=false` in `03-dev/frontend/.env.local` connects the frontend directly to the real Go + PostgreSQL backend.

### 2. Run Migrations, Seed Data & Launch Full Stack

**Option A — Automated Windows Launcher (`03-dev/start-dev.ps1`):**
```powershell
powershell -ExecutionPolicy Bypass -File 03-dev/start-dev.ps1
```

**Option B — Manual Terminal Setup:**
```powershell
# 1. Run database migrations & idempotent seed
cd 03-dev/backend
go run ./cmd/migrate up
go run ./cmd/migrate seed

# 2. Start Go REST API (http://localhost:8080)
go run ./cmd/api
```

In a second terminal:
```powershell
# 3. Install dependencies & start Next.js (http://localhost:3000)
cd 03-dev/frontend
npm install
npm run dev
```

### Trying Sandbox Payment & Admin Role Setup
- **Midtrans Sandbox / Dev Payment Simulator:** When `APP_ENV=development` and default placeholder Midtrans credentials from `.env.example` are active, the checkout payment modal renders a built-in **Dev Payment Simulator** button (`KONFIRMASI BAYAR LUNAS`) that generates a valid `SHA-512` webhook payload and executes the official settlement pipeline (`/api/v1/dev/midtrans/simulate-settlement`). When real Midtrans Sandbox credentials are configured, the official Snap popup and Core API sync run end-to-end.
- **Shipping Origin Configuration:** Log in as an Admin and open **`/admin/settings`** to configure the store shipping origin cleanly inside the database (`store_settings`) without exposing origin coordinates in public responses.
- **Promoting a User to `ADMIN`:** After registering an account (via email/password or Google Sign-In), promote the user directly in PostgreSQL:
  ```sql
  UPDATE users SET role = 'ADMIN' WHERE email = 'your-account@example.com';
  ```

### Demo Credentials (Sandbox)

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| **Admin** | `admin@pumve.id` | `admin12345` | Full access to `/admin/*` (Hero, Products, Drops, Orders, Lookbook, Settings). Storefront checkout is locked in *Admin Preview Mode*. |
| **Customer** | *Register / Google OAuth* | — | Use 1-click **Continue with Google** or register a new account to test cart sync, Biteship shipping rates, and Midtrans Sandbox payment (`https://simulator.sandbox.midtrans.com`). |
