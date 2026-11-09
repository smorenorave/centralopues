[CmdletBinding()]
param(
  [string]$RepositoryRoot = "",
  [string]$Pm2Cli = (Join-Path $env:APPDATA "npm\node_modules\pm2\bin\pm2"),
  [string]$TaskName = "Centralopues-Repository-Sync"
)
$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($RepositoryRoot)) { $RepositoryRoot = Split-Path -Parent $PSScriptRoot }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Abre PowerShell como administrador, con la misma cuenta que administra PM2."
}
$root = (Resolve-Path -LiteralPath $RepositoryRoot).Path
$source = Join-Path $root "scripts\server-deploy.ps1"
$powershell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
& $powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $source -RepositoryRoot $root -Pm2Cli $Pm2Cli -CheckOnly
if ($LASTEXITCODE -ne 0) { throw "La comprobación previa falló. La tarea no fue registrada." }
$controller = Join-Path $root ".deploy\control"
New-Item -ItemType Directory -Force -Path $controller | Out-Null
$installed = Join-Path $controller "server-deploy.ps1"
Copy-Item -LiteralPath $source -Destination $installed -Force
$arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $installed + '" -RepositoryRoot "' + $root + '" -Pm2Cli "' + $Pm2Cli + '"'
$action = New-ScheduledTaskAction -Execute $powershell -Argument $arguments -WorkingDirectory $root
$periodic = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 3)
$login = New-ScheduledTaskTrigger -AtLogOn -User $identity.Name
$account = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($periodic, $login) -Principal $account -Settings $settings -Description "Actualiza origin/main, compila y despliega Centralo Pues en PM2." -Force | Out-Null
Write-Output "Tarea instalada: $TaskName. Comprobará main cada tres minutos y al iniciar sesión."
Write-Output "La cuenta $($identity.Name) debe mantener la sesión iniciada; bloquear la pantalla no impide la ejecución."
Write-Output "Los registros están en $root\.deploy\logs. El primer despliegue puede tardar varios minutos."
