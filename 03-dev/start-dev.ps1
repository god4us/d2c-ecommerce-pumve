$ErrorActionPreference = "Stop"

$devRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $devRoot "backend"
$frontendDir = Join-Path $devRoot "frontend"
$envFile = Join-Path $backendDir ".env"

Write-Host "=== PUMVE Full-Stack Local Dev Launcher ===" -ForegroundColor Cyan

if (-not (Test-Path $envFile)) {
    Write-Host "[!] File $envFile tidak ditemukan. Menyalin dari .env.example..." -ForegroundColor Yellow
    Copy-Item (Join-Path $backendDir ".env.example") $envFile
}

# 1. Cek koneksi PostgreSQL & jalankan migrasi + seed idempoten
Write-Host "[1/3] Memeriksa PostgreSQL (pumve_db), migrasi & seed data..." -ForegroundColor Yellow
Push-Location $backendDir
try {
    & go run ./cmd/migrate up
    if ($LASTEXITCODE -ne 0) {
        throw "Gagal terhubung ke PostgreSQL atau menjalankan migrasi. Pastikan service PostgreSQL aktif dan DATABASE_URL di 03-dev/backend/.env benar."
    }
    & go run ./cmd/migrate seed
    if ($LASTEXITCODE -ne 0) {
        throw "Gagal menjalankan seed idempoten."
    }
} finally {
    Pop-Location
}

# 2. Jalankan Backend Go (:8080) di jendela terpisah
Write-Host "[2/3] Menyalakan Backend Go API di http://localhost:8080 ..." -ForegroundColor Green
Start-Process powershell -WorkingDirectory $backendDir -ArgumentList @(
    "-NoExit",
    "-Command",
    "Write-Host '=== PUMVE BACKEND GO (:8080) ===' -ForegroundColor Cyan; go run ./cmd/api"
)

# 3. Jalankan Frontend Next.js (:3000) di jendela terpisah
Write-Host "[3/3] Menyalakan Frontend Next.js di http://localhost:3000 ..." -ForegroundColor Green
Start-Process powershell -WorkingDirectory $frontendDir -ArgumentList @(
    "-NoExit",
    "-Command",
    "Write-Host '=== PUMVE FRONTEND NEXT.JS (:3000) ===' -ForegroundColor Cyan; npm run dev"
)

Write-Host ""
Write-Host "Full-Stack PUMVE berjalan!" -ForegroundColor Cyan
Write-Host "  Storefront : http://localhost:3000"
Write-Host "  API Health : http://localhost:8080/api/v1/health"
Write-Host "  Akun Seed  :"
Write-Host "    - Customer : rifky@pumve.id / password123"
Write-Host "    - Admin    : admin@pumve.id / admin12345"
