#Requires -RunAsAdministrator
<#
  Restablece la contraseña del usuario "postgres" de PostgreSQL 18 y crea (o actualiza)
  el usuario y la base de datos "nicho_lab" que usa Nicho Zero Lab.

  Ejecútalo en PowerShell abierto como administrador, desde la carpeta del proyecto:
    powershell -ExecutionPolicy Bypass -File .\scripts\reset-postgres-password.ps1

  Qué hace:
    1. Pide la nueva contraseña de "postgres" y la de "nicho_lab" (no se muestran en pantalla).
    2. Durante unos segundos permite entrar sin contraseña SOLO desde este PC (127.0.0.1 y ::1).
    3. Cambia las contraseñas y crea la base "nicho_lab" si no existe.
    4. Restaura la configuración original de acceso y reinicia el servicio, aunque algo falle.
    5. Comprueba la conexión y actualiza DATABASE_URL en el archivo .env del proyecto.
#>
$ErrorActionPreference = "Stop"

$pgRoot  = "C:\Program Files\PostgreSQL\18"
$psql    = Join-Path $pgRoot "bin\psql.exe"
$hba     = Join-Path $pgRoot "data\pg_hba.conf"
$service = "postgresql-x64-18"
$conf    = Join-Path $pgRoot "data\postgresql.conf"
# Read the real port from postgresql.conf (this machine may not use the documented 5433).
$portLine = Select-String -Path $conf -Pattern '^\s*port\s*=\s*(\d+)' | Select-Object -First 1
$port    = if ($portLine) { [int]$portLine.Matches[0].Groups[1].Value } else { 5432 }
Write-Host "PostgreSQL usa el puerto $port."
$envFile = Join-Path (Split-Path -Parent $PSScriptRoot) ".env"

function Read-NewPassword([string]$label) {
  $first  = Read-Host $label -AsSecureString
  $second = Read-Host "Repítela" -AsSecureString
  $a = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($first))
  $b = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($second))
  if ($a -ne $b) { throw "Las contraseñas no coinciden. Vuelve a ejecutar el script." }
  if ($a.Length -lt 8) { throw "La contraseña debe tener al menos 8 caracteres." }
  return $a
}

function ConvertTo-SqlLiteral([string]$value) { return "'" + $value.Replace("'", "''") + "'" }

function Write-Utf8NoBom([string]$path, [string]$text) {
  [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding $false))
}

foreach ($path in @($psql, $hba)) {
  if (-not (Test-Path $path)) { throw "No se encontró $path" }
}

$postgresPassword = Read-NewPassword "Nueva contraseña para el usuario postgres"
$labPassword      = Read-NewPassword "Contraseña para el usuario nicho_lab (la usará el laboratorio)"

$backup  = "$hba.antes-de-restablecer"
$sqlFile = Join-Path $env:TEMP ("nicho-lab-" + [guid]::NewGuid().ToString("N") + ".sql")

$sqlTemplate = @'
ALTER USER postgres WITH PASSWORD __POSTGRES_PASSWORD__;
DO $nicho$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'nicho_lab') THEN
    ALTER ROLE nicho_lab WITH LOGIN CREATEDB PASSWORD __LAB_PASSWORD__;
  ELSE
    CREATE ROLE nicho_lab LOGIN CREATEDB PASSWORD __LAB_PASSWORD__;
  END IF;
END
$nicho$;
SELECT 'CREATE DATABASE nicho_lab OWNER nicho_lab' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'nicho_lab')\gexec
'@
$sql = $sqlTemplate.Replace("__POSTGRES_PASSWORD__", (ConvertTo-SqlLiteral $postgresPassword)).Replace("__LAB_PASSWORD__", (ConvertTo-SqlLiteral $labPassword))

Copy-Item $hba $backup -Force
try {
  $original = [IO.File]::ReadAllText($hba)
  # Only the local IPv4/IPv6 lines switch to "trust"; nothing else changes.
  $trusted = [regex]::Replace($original, '(?m)^(host\s+all\s+all\s+(?:127\.0\.0\.1/32|::1/128)\s+)\S+', '${1}trust')
  Write-Utf8NoBom $hba $trusted

  Write-Host "Reiniciando PostgreSQL con acceso local temporal..."
  Restart-Service $service

  Write-Utf8NoBom $sqlFile $sql
  $applied = $false
  for ($i = 0; $i -lt 10 -and -not $applied; $i++) {
    & $psql -w -q -U postgres -h localhost -p $port -d postgres -v ON_ERROR_STOP=1 -f $sqlFile
    if ($LASTEXITCODE -eq 0) { $applied = $true } else { Start-Sleep -Seconds 1 }
  }
  if (-not $applied) { throw "No se pudieron aplicar los cambios en PostgreSQL." }
  Write-Host "Contraseñas actualizadas y base nicho_lab lista."
}
finally {
  Remove-Item $sqlFile -Force -ErrorAction SilentlyContinue
  Copy-Item $backup $hba -Force
  Restart-Service $service
  if ((Get-FileHash $hba).Hash -eq (Get-FileHash $backup).Hash) { Remove-Item $backup -Force }
  Write-Host "Configuración de acceso original restaurada (vuelve a pedir contraseña)."
}

$env:PGPASSWORD = $labPassword
& $psql -w -U nicho_lab -h localhost -p $port -d nicho_lab -tAc "SELECT current_user" | Out-Null
$verified = ($LASTEXITCODE -eq 0)
Remove-Item Env:PGPASSWORD
if (-not $verified) { throw "Los cambios se aplicaron, pero no se pudo entrar como nicho_lab. Revisa que el servicio esté activo." }

$url  = "postgresql://nicho_lab:" + [uri]::EscapeDataString($labPassword) + "@localhost:$port/nicho_lab?schema=public"
$line = 'DATABASE_URL="' + $url + '"'
if (Test-Path $envFile) {
  $envText = [IO.File]::ReadAllText($envFile)
  if ($envText -match '(?m)^DATABASE_URL=') {
    $envText = [regex]::Replace($envText, '(?m)^DATABASE_URL=[^\r\n]*', { param($m) $line })
  } else {
    $envText = $line + "`n" + $envText
  }
} else {
  $envText = $line + "`n"
}
Write-Utf8NoBom $envFile $envText

$postgresPassword = $null
$labPassword = $null
Write-Host ""
Write-Host "Listo. Se puede entrar como nicho_lab y el archivo .env quedó actualizado."
Write-Host "Guarda la contraseña de postgres en un lugar seguro: el laboratorio no la necesita."
