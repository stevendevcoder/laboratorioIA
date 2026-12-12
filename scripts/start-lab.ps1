<#
  Arranca Nicho Zero Lab en modo producción en http://127.0.0.1:3005 y abre el navegador.
  Es lo que ejecuta el acceso directo del escritorio (scripts\create-shortcut.ps1).
  Usa el puerto 3005 porque el 3000 suele estar ocupado por otros proyectos en Docker.

    powershell -ExecutionPolicy Bypass -File .\scripts\start-lab.ps1              # ventana visible
    powershell -ExecutionPolicy Bypass -File .\scripts\start-lab.ps1 -Background  # sin navegador, salida en logs\lab.log

  Pasos:
  1. Si el laboratorio ya está corriendo, solo abre el navegador.
  2. Comprueba PostgreSQL (servicio postgresql-x64-18) y arranca Ollama si está instalado y apagado.
  3. Aplica migraciones pendientes (prisma migrate deploy: nunca borra datos).
  4. Si el código cambió desde la última compilación, vuelve a compilar.
  5. Inicia el servidor. Cerrar la ventana apaga el laboratorio.
#>
param([switch]$Background)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$port = 3005
$url = "http://127.0.0.1:$port"
$logDir = Join-Path $root "logs"
$log = Join-Path $logDir "lab.log"

Set-Location $root
New-Item -ItemType Directory -Force $logDir | Out-Null
if (-not $Background) { $Host.UI.RawUI.WindowTitle = "Nicho Zero Lab - $url" }

function Write-Step([string]$text, [string]$color = "Gray") {
  if ($Background) { Add-Content -Encoding utf8 $log "$(Get-Date -Format s) $text" }
  else { Write-Host $text -ForegroundColor $color }
}

function Stop-WithError([string]$text) {
  Write-Step $text "Red"
  if (-not $Background) { Read-Host "Pulsa Enter para cerrar" | Out-Null }
  exit 1
}

# Runs an npm script; in background mode the output goes to the log.
function Invoke-Npm([string]$script) {
  if ($Background) { cmd.exe /c "npm run $script >> `"$log`" 2>&1" }
  else { cmd.exe /c "npm run $script" | Out-Host }
  return $LASTEXITCODE
}

function Test-LabResponds {
  try {
    $r = Invoke-WebRequest "$url/" -UseBasicParsing -TimeoutSec 5
    return $r.Content -match "Nicho Zero Lab"
  } catch { return $false }
}

# 1. Already running?
if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
  if (Test-LabResponds) {
    Write-Step "El laboratorio ya está corriendo en $url." "Green"
    if (-not $Background) { Start-Process $url }
    exit 0
  }
  Stop-WithError "El puerto $port está ocupado por otro programa. Ciérralo o cambia `$port en scripts\start-lab.ps1."
}

# 2. PostgreSQL and Ollama.
$svc = Get-Service "postgresql-x64-18" -ErrorAction SilentlyContinue
if (-not $svc) {
  Write-Step "Aviso: no encontré el servicio postgresql-x64-18." "Yellow"
} elseif ($svc.Status -ne "Running") {
  Write-Step "Esperando a PostgreSQL..."
  try { Start-Service $svc.Name -ErrorAction Stop } catch { }
  for ($i = 0; $i -lt 30 -and (Get-Service $svc.Name).Status -ne "Running"; $i++) { Start-Sleep -Seconds 2 }
  if ((Get-Service $svc.Name).Status -ne "Running") {
    Stop-WithError "PostgreSQL no está iniciado. Ábrelo desde services.msc (servicio postgresql-x64-18) y vuelve a intentarlo."
  }
}

$ollamaApp = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama app.exe"
$ollamaUp = $true
try { Invoke-WebRequest "http://127.0.0.1:11434/api/version" -UseBasicParsing -TimeoutSec 2 | Out-Null } catch { $ollamaUp = $false }
if (-not $ollamaUp -and (Test-Path $ollamaApp)) {
  Write-Step "Iniciando Ollama..."
  Start-Process $ollamaApp
}

# 3. Pending migrations (non-destructive).
Write-Step "Revisando la base de datos..."
if ((Invoke-Npm "db:deploy") -ne 0) { Stop-WithError "No se pudieron aplicar las migraciones. Revisa que PostgreSQL esté encendido y el archivo .env." }

# 4. Rebuild when the code is newer than the last build.
$buildId = Join-Path $root ".next\BUILD_ID"
$needsBuild = -not (Test-Path $buildId)
if (-not $needsBuild) {
  $builtAt = (Get-Item $buildId).LastWriteTime
  $sources = @(Get-ChildItem (Join-Path $root "src"), (Join-Path $root "prisma") -Recurse -File |
    Where-Object { $_.FullName -notlike "*\src\generated\*" })
  $sources += Get-ChildItem $root -File | Where-Object { $_.Name -in @("package.json", "package-lock.json", "next.config.ts") }
  $needsBuild = [bool]($sources | Where-Object { $_.LastWriteTime -gt $builtAt } | Select-Object -First 1)
}
if ($needsBuild) {
  Write-Step "El código cambió: compilando (tarda uno o dos minutos)..." "Cyan"
  if ((Invoke-Npm "db:generate") -ne 0) { Stop-WithError "Falló prisma generate." }
  if ((Invoke-Npm "build") -ne 0) { Stop-WithError "Falló la compilación (npm run build). Revisa los errores de arriba." }
}

# 5. Start the server.
$next = Join-Path $root "node_modules\next\dist\bin\next"
if ($Background) {
  Write-Step "Iniciando el laboratorio en $url"
  cmd.exe /c "node `"$next`" start -H 127.0.0.1 -p $port >> `"$log`" 2>&1"
  exit $LASTEXITCODE
}

Write-Host ""
Write-Host "Iniciando Nicho Zero Lab en $url" -ForegroundColor Green
Write-Host "Cierra esta ventana para apagar el laboratorio." -ForegroundColor DarkGray
Write-Host ""
$server = Start-Process node -ArgumentList "`"$next`" start -H 127.0.0.1 -p $port" -NoNewWindow -PassThru
$null = $server.Handle # keeps the exit code readable after the process ends
for ($i = 0; $i -lt 60 -and -not $server.HasExited; $i++) {
  if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { Start-Process $url; break }
  Start-Sleep -Milliseconds 500
}
$server.WaitForExit()
if ($server.ExitCode -ne 0) { Stop-WithError "El servidor se detuvo con un error (código $($server.ExitCode))." }
