# Menyiapkan dan menjalankan antinyawit di Windows.
#   mulai.ps1                      memakai SQLite, atau database di berkas .env
#   mulai.ps1 -Supabase REF        menghubungkan ke Supabase dulu; REF adalah ID proyek
#   mulai.ps1 -Gemini              memasukkan kunci API Gemini dulu
param([string]$Supabase, [switch]$Gemini)
$ErrorActionPreference = 'Stop'
$akar = $PSScriptRoot
# Venv ditaruh di path pendek karena pemasangan gagal bila path proyek terlalu panjang.
$venv = if ($env:ANTINYAWIT_VENV) { $env:ANTINYAWIT_VENV } else { "$HOME\.antinyawit\venv" }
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
# Di komputer sendiri, mode demo aktif kecuali MODE_DEMO diatur di .env.
if (-not $env:MODE_DEMO -and -not ((Test-Path "$akar\.env") -and (Select-String -Path "$akar\.env" -Pattern '^\s*MODE_DEMO\s*=\s*\S' -Quiet))) { $env:MODE_DEMO = '1' }
$sambungan = @()
if ($Supabase) { $sambungan += $Supabase }
if ($Gemini) { $sambungan += 'gemini' }
foreach ($s in $sambungan) {
    Push-Location "$akar\backend"
    & $py -m app.hubungkan $s
    $gagal = $LASTEXITCODE
    Pop-Location
    if ($gagal) { exit 1 }
}
$port = if ($env:PORT) { $env:PORT } else { 8000 }
Write-Host "Buka http://localhost:$port  (Ctrl+C untuk berhenti)"
& $py -m uvicorn app.main:app --app-dir "$akar\backend" --port $port
