<#
  Crea (o reemplaza) el acceso directo "Nicho Zero Lab" en el escritorio.
  Al abrirlo se ejecuta scripts\start-lab.ps1: arranca el laboratorio y abre el navegador.
    powershell -ExecutionPolicy Bypass -File .\scripts\create-shortcut.ps1
#>
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$startScript = Join-Path $PSScriptRoot "start-lab.ps1"
$icon = Join-Path $root "src\app\favicon.ico"
$desktop = [Environment]::GetFolderPath("Desktop")
$path = Join-Path $desktop "Nicho Zero Lab.lnk"

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($path)
$shortcut.TargetPath = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
$shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$startScript`""
$shortcut.WorkingDirectory = $root
$shortcut.Description = "Arranca Nicho Zero Lab en http://127.0.0.1:3005"
if (Test-Path $icon) { $shortcut.IconLocation = "$icon,0" }
$shortcut.Save()

Write-Host "Acceso directo creado: $path"
