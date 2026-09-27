param()
$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskRelease = '.next-landing-release'
$taskManifestPath = Join-Path $taskRoot "$taskRelease/server/app-paths-manifest.json"
if (-not (Test-Path -LiteralPath (Join-Path $taskRoot "$taskRelease/BUILD_ID"))) {
  throw 'La compilación de Landing Page no está terminada.'
}
$taskRoutes = Get-Content -LiteralPath $taskManifestPath -Raw | ConvertFrom-Json
if (-not $taskRoutes.PSObject.Properties['/(workspace)/landing-page/page']) {
  throw 'La compilación no contiene la página de configuración.'
}
$taskPm2 = Join-Path $env:APPDATA 'npm/node_modules/pm2/bin/pm2'
if (-not (Test-Path -LiteralPath $taskPm2)) { throw 'No se encontró PM2 en la instalación del usuario.' }
Set-Location -LiteralPath $taskRoot
$taskPreviousDist = $env:NEXT_DIST_DIR
try {
  $env:NEXT_DIST_DIR = $taskRelease
  & node $taskPm2 restart centralopues-web --update-env
  if ($LASTEXITCODE -ne 0) { throw 'PM2 no permitió reiniciar Centralo Pues. Ejecuta este script desde PowerShell como administrador.' }
  $taskHealthy = $false
  for ($attempt = 0; $attempt -lt 15; $attempt++) {
    Start-Sleep -Seconds 2
    try {
      $taskHealth = Invoke-RestMethod 'http://127.0.0.1:3100/api/health' -TimeoutSec 5
      if ($taskHealth.status -eq 'ok') { $taskHealthy = $true; break }
    } catch { }
  }
  if (-not $taskHealthy) {
    $env:NEXT_DIST_DIR = '.next-production-v2'
    & node $taskPm2 restart centralopues-web --update-env
    throw 'La versión nueva no respondió. Se solicitó volver a la compilación anterior.'
  }
  & node $taskPm2 save
  if ($LASTEXITCODE -ne 0) { throw 'La versión está activa, pero PM2 no pudo guardar el arranque. Ejecuta pm2 save desde la misma terminal.' }
  Write-Host 'Centralo Pues actualizado. Abre https://centralopues.online/landing-page y recarga con Ctrl+F5.'
} finally {
  if ($null -eq $taskPreviousDist) { Remove-Item Env:NEXT_DIST_DIR -ErrorAction SilentlyContinue }
  else { $env:NEXT_DIST_DIR = $taskPreviousDist }
}
