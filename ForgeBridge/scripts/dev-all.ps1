# Bản Windows (PowerShell 5.1+) của dev-all.sh: khởi động / dừng / kiểm tra toàn bộ hệ thống để phát triển.
#   .\ForgeBridge\scripts\dev-all.ps1 start [-Mode core|bridge]
#   .\ForgeBridge\scripts\dev-all.ps1 stop | status | logs <tên>
# Chế độ mặc định lấy từ $env:FORGE_MODE, không có thì "bridge" (giống dev-all.sh). "core" = giai đoạn 2: không chạy
# ForgeBridge, Lõi gửi sự kiện thẳng sang module Công việc. Đổi chế độ: stop rồi start.
# Cần: Docker Desktop đang chạy, Node >= 22.13, JDK 21+. Log và pid ở <repo>\.forge-run.
param(
  [Parameter(Position = 0)][ValidateSet('start', 'stop', 'status', 'logs')][string]$Command = 'status',
  [Parameter(Position = 1)][string]$Name = '',
  [ValidateSet('core', 'bridge', '')][string]$Mode = ''
)
$ErrorActionPreference = 'Stop'

$BridgeDir = Split-Path -Parent $PSScriptRoot
$Root = if ($env:FORGE_ROOT) { $env:FORGE_ROOT } else { Split-Path -Parent $BridgeDir }
$Run = if ($env:FORGE_RUN_DIR) { $env:FORGE_RUN_DIR } else { Join-Path $Root '.forge-run' }
New-Item -ItemType Directory -Force $Run | Out-Null

function Get-EnvValue([string]$Key, [string]$File) {
  if (-not (Test-Path $File)) { return '' }
  $line = Get-Content $File | Where-Object { $_ -match "^$Key=" } | Select-Object -Last 1
  if ($line) { return ($line -split '=', 2)[1] } else { return '' }
}
function First([string[]]$Values) { foreach ($v in $Values) { if ($v) { return $v } }; return '' }

if (-not $Mode) { $Mode = First @($env:FORGE_MODE, 'bridge') }
$BridgeSecret = First @($env:BRIDGE_SECRET, (Get-EnvValue 'BRIDGE_SECRET' "$BridgeDir\.env"), 'dev-only-bridge-secret-change-me')
$WebhookSecret = First @($env:WEBHOOK_SECRET, (Get-EnvValue 'WORKHUB_WEBHOOK_SECRET' "$BridgeDir\.env"), 'dev-only-webhook-secret')
$CoreJwt = First @($env:CORE_JWT_SECRET, (Get-EnvValue 'JWT_SECRET' "$Root\SmartSpec\backend\.env"), 'dev-jwt-access-secret-0123456789abcdef')
$WorkCoreSecret = $CoreJwt
if ($CoreJwt.Length -lt 32) {
  Write-Host '  ! JWT_SECRET của SmartSpec ngắn hơn 32 byte: module Công việc sẽ không nhận token Lõi'
  $WorkCoreSecret = ''
}

# Chạy một dịch vụ nền: biến môi trường riêng (chỉ cho tiến trình con), log vào .forge-run\<tên>.log
function Start-Service2([string]$SvcName, [string]$Dir, [string]$File, [string[]]$Arguments, [hashtable]$Env = @{}) {
  $pidFile = Join-Path $Run "$SvcName.pid"
  if (Test-Path $pidFile) {
    $old = Get-Content $pidFile
    if (Get-Process -Id $old -ErrorAction SilentlyContinue) { Write-Host "• $SvcName đang chạy"; return }
  }
  if ($File -eq 'npx.cmd' -and -not (Test-Path (Join-Path $Dir 'node_modules'))) {
    Write-Host "  … cài thư viện cho $SvcName (npm install, lần đầu)"
    & cmd.exe /c "cd /d `"$Dir`" && npm install >nul 2>&1"
  }
  $saved = @{}
  foreach ($k in $Env.Keys) { $saved[$k] = [Environment]::GetEnvironmentVariable($k, 'Process'); [Environment]::SetEnvironmentVariable($k, $Env[$k], 'Process') }
  try {
    $log = Join-Path $Run "$SvcName.log"
    $p = Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $Dir -WindowStyle Hidden -PassThru `
      -RedirectStandardOutput $log -RedirectStandardError (Join-Path $Run "$SvcName.err.log")
    Set-Content -Path $pidFile -Value $p.Id
    Write-Host "• đã chạy $SvcName (log: $log)"
  } finally {
    foreach ($k in $saved.Keys) { [Environment]::SetEnvironmentVariable($k, $saved[$k], 'Process') }
  }
}

function Test-Http([string]$Url) {
  try { Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3 | Out-Null; return $true }
  catch { return [bool]$_.Exception.Response }  # có trả lời (kể cả 401/404) = dịch vụ đã lên
}

function Wait-Http([string]$SvcName, [string]$Url, [int]$Seconds) {
  for ($i = 0; $i -lt $Seconds; $i++) {
    if (Test-Http $Url) { Write-Host "  ✓ $SvcName đã lên"; return }
    Start-Sleep -Seconds 1
  }
  Write-Host "  ✗ $SvcName chưa lên sau $Seconds giây — xem $Run\$SvcName.log và $SvcName.err.log"
}

$Services = @(
  @{ Name = 'workhub-backend'; Url = 'http://localhost:8080/actuator/health' },
  @{ Name = 'workhub-frontend'; Url = 'http://localhost:5173' },
  @{ Name = 'forgebridge'; Url = 'http://localhost:8090/health' },
  @{ Name = 'smartspec-backend'; Url = 'http://localhost:8000/api/health' },
  @{ Name = 'smartspec-frontend'; Url = 'http://localhost:5174' }
)

switch ($Command) {
  'start' {
    Write-Host 'Cơ sở dữ liệu (Docker)…'
    foreach ($d in @('SmartSpec', 'WorkHub')) {
      Push-Location (Join-Path $Root $d)
      try {
        # --wait: chờ healthcheck (Mongo là node chính, Postgres nhận kết nối); lần đầu còn tải image
        # qua cmd: PowerShell 5.1 coi dòng tiến trình docker ghi ra stderr là lỗi
        & cmd.exe /c 'docker compose up -d --wait --wait-timeout 180 >nul 2>&1'
        if ($LASTEXITCODE -ne 0) { Write-Host "  ! $d compose lỗi (xem: cd $d; docker compose logs)" }
      } finally { Pop-Location }
    }
    Write-Host "Chế độ: $Mode"

    $work = @{ SPRING_PROFILES_ACTIVE = 'postgres'; RATE_LIMIT_ENABLED = 'false'; INTEGRATION_WEBHOOK_SECRET = $WebhookSecret; CORE_JWT_SECRET = $WorkCoreSecret }
    if ($Mode -eq 'core') { $work.SELF_REGISTRATION = 'false' }
    else { $work.INTEGRATION_WEBHOOK_URL = 'http://localhost:8090/webhooks/workhub'; $work.INTEGRATION_IDENTITY_URL = 'http://localhost:8090/identity/smartspec/verify' }
    Start-Service2 'workhub-backend' "$Root\WorkHub\backend" "$Root\WorkHub\backend\mvnw.cmd" @('-q', 'spring-boot:run') $work
    Start-Service2 'workhub-frontend' "$Root\WorkHub\frontend" 'npx.cmd' @('vite')

    if ($Mode -eq 'core') { Write-Host '• ForgeBridge không chạy (chế độ Lõi)' }
    elseif (Test-Path "$BridgeDir\.env") { Start-Service2 'forgebridge' $BridgeDir 'npx.cmd' @('tsx', '--env-file=.env', 'src/main.ts') }
    else {
      Start-Service2 'forgebridge' $BridgeDir 'npx.cmd' @('tsx', 'src/main.ts') @{ PORT = '8090'; BRIDGE_SECRET = $BridgeSecret; WORKHUB_WEBHOOK_SECRET = $WebhookSecret
        WORKHUB_API_URL = 'http://localhost:8080'; WORKHUB_PUBLIC_URL = 'http://localhost:5173'; SMARTSPEC_API_URL = 'http://localhost:8000' }
    }

    # biến truyền ở đây thắng giá trị trong backend\.env (dotenv không ghi đè biến đã có)
    $core = @{ BRIDGE_SECRET = $BridgeSecret; INTEGRATION_KEY = $WebhookSecret; WORK_API_URL = 'http://localhost:8080' }
    if ($Mode -eq 'core') { $core.WORKHUB_ENABLED = 'false'; $core.CORE_EVENTS_ENABLED = 'true' }
    if (-not (Test-Path "$Root\SmartSpec\backend\.env")) {
      Write-Host '  ! Thiếu SmartSpec\backend\.env — dùng giá trị dev tạm (không gửi được email)'
      $core += @{ PORT = '8000'; DEV = 'true'; CLIENT_URL = 'http://localhost:5174'; MONGO_URI = 'mongodb://localhost:27017/smartspec?directConnection=true'
        REDIS_URI = 'redis://localhost:6488'; JWT_SECRET = $CoreJwt; JWT_REFRESH_SECRET = 'dev-jwt-refresh-secret'; JWT_OTP_SECRET = 'dev-jwt-otp-secret'
        JWT_EMAIL_SECRET = 'dev-jwt-email-secret'; UPLOADS_PATH = './uploads'; GOOGLE_OAUTH_CLIENT_ID = 'unset'; GOOGLE_OAUTH_CLIENT_SECRET = 'unset'
        GOOGLE_OAUTH_REDIRECT_URL = 'http://localhost:8000/api/auth/google/oauth'; BRIDGE_URL = 'http://localhost:8090' }
    }
    Start-Service2 'smartspec-backend' "$Root\SmartSpec\backend" 'npx.cmd' @('ts-node', 'executable/command-ingress/main.ts') $core
    Start-Service2 'smartspec-frontend' "$Root\SmartSpec\frontend" 'npx.cmd' @('vite') @{ VITE_API_TARGET = 'http://localhost:8000' }

    Wait-Http 'workhub-backend' 'http://localhost:8080/actuator/health' 180
    if ($Mode -ne 'core') { Wait-Http 'forgebridge' 'http://localhost:8090/health' 30 }
    Wait-Http 'smartspec-backend' 'http://localhost:8000/api/health' 120
    Wait-Http 'smartspec-frontend' 'http://localhost:5174' 30
    Wait-Http 'workhub-frontend' 'http://localhost:5173' 30
    Write-Host ''
    Write-Host '  Ứng dụng   http://localhost:5174     (Lõi :8000)'
    Write-Host '  WorkHub    http://localhost:5173     (backend :8080)'
    Write-Host "  Dừng: $PSCommandPath stop"
  }
  'stop' {
    foreach ($f in Get-ChildItem $Run -Filter '*.pid' -ErrorAction SilentlyContinue) {
      $id = Get-Content $f.FullName
      # cả cây tiến trình: npx/mvnw sinh tiến trình con (node, java)
      & cmd.exe /c "taskkill /PID $id /T /F >nul 2>&1"
      if ($LASTEXITCODE -eq 0) { Write-Host "• đã dừng $($f.BaseName)" }
      Remove-Item $f.FullName -Force
    }
    Write-Host 'Cơ sở dữ liệu vẫn chạy; tắt bằng: cd SmartSpec; docker compose down; cd ..\WorkHub; docker compose down'
  }
  'status' {
    foreach ($s in $Services) { if (Test-Http $s.Url) { Write-Host "✓ $($s.Name)" } else { Write-Host "✗ $($s.Name)" } }
  }
  'logs' {
    if (-not $Name) { throw 'Cần tên dịch vụ, ví dụ: logs smartspec-backend' }
    Get-Content (Join-Path $Run "$Name.log") -Tail 60 -Wait
  }
}
