<#
  Arranca Nicho Zero Lab en modo producción en http://127.0.0.1:3005.
  Lo usa la tarea programada que crea install-autostart.ps1, pero también se puede ejecutar a mano:
    powershell -ExecutionPolicy Bypass -File .\scripts\start-lab.ps1

  - Si no hay compilación (.next\BUILD_ID) la genera con "npm run build".
  - Si el puerto 3005 ya está ocupado, no hace nada (el laboratorio ya está corriendo).
  - La salida queda en logs\lab.log.
#>
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$port = 3005
$logDir = Join-Path $root "logs"
$log = Join-Path $logDir "lab.log"

Set-Location $root
New-Item -ItemType Directory -Force $logDir | Out-Null

if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
  Add-Content -Encoding utf8 $log "$(Get-Date -Format s) El puerto $port ya está en uso; no se inicia otra copia."
  exit 0
}

# Give PostgreSQL a moment after a cold boot (the app works without it, but shows errors).
for ($i = 0; $i -lt 30; $i++) {
  $svc = Get-Service "postgresql-x64-18" -ErrorAction SilentlyContinue
  if (-not $svc -or $svc.Status -eq "Running") { break }
  Start-Sleep -Seconds 2
}

if (-not (Test-Path (Join-Path $root ".next\BUILD_ID"))) {
  Add-Content -Encoding utf8 $log "$(Get-Date -Format s) No hay compilación; ejecutando npm run build..."
  cmd.exe /c "npm run build >> `"$log`" 2>&1"
  if ($LASTEXITCODE -ne 0) { throw "Falló npm run build; revisa $log" }
}

Add-Content -Encoding utf8 $log "$(Get-Date -Format s) Iniciando el laboratorio en http://127.0.0.1:$port"
cmd.exe /c "npm run start >> `"$log`" 2>&1"
