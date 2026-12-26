# Menyiapkan dan menjalankan antiMBD di Windows.
#   mulai.ps1                      memakai SQLite, atau database di berkas .env
#   mulai.ps1 -Supabase REF        menghubungkan ke Supabase dulu; REF adalah ID proyek
param([string]$Supabase)
$ErrorActionPreference = 'Stop'
$akar = $PSScriptRoot
# Venv ditaruh di path pendek karena pemasangan gagal bila path proyek terlalu panjang.
$venv = if ($env:ANTIMBD_VENV) { $env:ANTIMBD_VENV } else { "$HOME\.antimbd\venv" }
$py = "$venv\Scripts\python.exe"

if (-not (Test-Path $py)) {
    python -m venv $venv
    if ($LASTEXITCODE) { throw 'Gagal membuat venv. Pastikan Python 3.12 atau lebih baru terpasang.' }
}
& $py -m pip install -q --disable-pip-version-check -r "$akar\backend\requirements.txt"
if ($LASTEXITCODE) { throw 'Gagal memasang dependensi Python.' }

if (-not (Test-Path "$akar\frontend\dist\index.html")) {
    Push-Location "$akar\frontend"
    npm ci
    if ($LASTEXITCODE) { throw 'npm ci gagal.' }
    npm run build
    if ($LASTEXITCODE) { throw 'npm run build gagal.' }
    Pop-Location
}
if ($Supabase) {
    Push-Location "$akar\backend"
    & $py -m app.hubungkan $Supabase
    $gagal = $LASTEXITCODE
    Pop-Location
    if ($gagal) { exit 1 }
}
$port = if ($env:PORT) { $env:PORT } else { 8000 }
Write-Host "Buka http://localhost:$port  (Ctrl+C untuk berhenti)"
& $py -m uvicorn app.main:app --app-dir "$akar\backend" --port $port
