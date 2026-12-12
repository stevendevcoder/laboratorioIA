<#
  Crea (o reemplaza) la tarea programada "Nicho Zero Lab" que arranca el laboratorio
  al iniciar sesión en Windows, oculta, en http://127.0.0.1:3005.
    powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1

  Para quitarla:
    powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1 -Remove
#>
param([switch]$Remove)
$ErrorActionPreference = "Stop"

$taskName = "Nicho Zero Lab"
$startScript = Join-Path $PSScriptRoot "start-lab.ps1"

if ($Remove) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Tarea '$taskName' eliminada."
  exit 0
}

$user = "$env:USERDOMAIN\$env:USERNAME"
$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$startScript`" -Background" `
  -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$trigger.Delay = "PT20S"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
  -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
  -Principal $principal -Description "Arranca Nicho Zero Lab en http://127.0.0.1:3005" -Force | Out-Null

Write-Host "Tarea '$taskName' creada: el laboratorio arrancará al iniciar sesión."
Write-Host "Para iniciarla ahora: Start-ScheduledTask -TaskName '$taskName'"
