[CmdletBinding()]
param(
  [string]$RepositoryRoot = "",
  [string]$Pm2Cli = (Join-Path $env:APPDATA "npm\node_modules\pm2\bin\pm2"),
  [switch]$CheckOnly
)
$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($RepositoryRoot)) { $RepositoryRoot = Split-Path -Parent $PSScriptRoot }

function Invoke-Checked {
  param([string]$Exe, [string[]]$Arguments)
  & $Exe @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Exe terminó con código $LASTEXITCODE." }
}
function Write-DeployJson {
  param([string]$Path, $Value)
  [IO.File]::WriteAllText($Path, ($Value | ConvertTo-Json -Depth 30), (New-Object Text.UTF8Encoding($false)))
}
function Get-DeploymentDecision {
  param([string]$Current, [string]$Target, [string]$Applied, [bool]$Clean, [bool]$FastForward)
  if (-not $Clean) { throw "Hay cambios locales sin commit. No se reemplazarán." }
  if (-not $FastForward) { throw "La rama local diverge de origin/main. Resuelve Git manualmente." }
  return ($Target -ne $Applied)
}
function Wait-Healthy {
  param([string]$Url, [switch]$JsonHealth)
  for ($attempt = 0; $attempt -lt 24; $attempt++) {
    try {
      $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 5
      if ($response.StatusCode -eq 200) {
        if (-not $JsonHealth -or (($response.Content | ConvertFrom-Json).status -eq "ok")) { return }
      }
    } catch { }
    Start-Sleep -Seconds 5
  }
  throw "La aplicación no respondió correctamente: $Url"
}
function Get-Pm2Apps {
  $raw = & $script:Node (Join-Path $RepositoryRoot "scripts\pm2-deploy-state.cjs") $script:Pm2Cli
  if ($LASTEXITCODE -ne 0) { throw "Sin acceso a PM2. Ejecuta con la misma cuenta y elevación que administra PM2." }
  try { return @((($raw -join [Environment]::NewLine) | ConvertFrom-Json)) }
  catch { throw "PM2 no devolvió una lista válida de procesos." }
}
function Invoke-Deploy {
  $root = (Resolve-Path -LiteralPath $RepositoryRoot).Path
  $control = Join-Path $root ".deploy"
  New-Item -ItemType Directory -Force -Path $control | Out-Null
  $lock = $null; $transcript = $false
  $previousLocation = Get-Location
  $previousDist = $env:NEXT_DIST_DIR
  $previousNodeEnv = $env:NODE_ENV
  $previousBackup = $env:BACKUP_DIRECTORY
  $previousOrigin = $env:CENTRALOPUES_API_ORIGIN
  try {
    try { $lock = [IO.File]::Open((Join-Path $control "deploy.lock"), "OpenOrCreate", "ReadWrite", "None") }
    catch { Write-Output "Otra actualización está en curso."; return }
    New-Item -ItemType Directory -Force -Path (Join-Path $control "logs") | Out-Null
    Start-Transcript -Path (Join-Path $control ("logs\" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".log")) | Out-Null
    $transcript = $true
    Set-Location -LiteralPath $root
    $script:Node = (Get-Command node.exe -ErrorAction Stop).Source
    $npm = (Get-Command npm.cmd -ErrorAction Stop).Source
    if (-not (Test-Path -LiteralPath $Pm2Cli)) { throw "No se encontró PM2 en $Pm2Cli." }
    $script:Pm2Cli = $Pm2Cli
    $remote = (& git remote get-url origin)
    if ($LASTEXITCODE -ne 0 -or $remote -notin @("https://github.com/smorenorave/centralopues.git", "git@github.com:smorenorave/centralopues.git")) { throw "origin no corresponde a smorenorave/centralopues." }
    $branch = & git branch --show-current
    if ($LASTEXITCODE -ne 0 -or $branch -ne "main") { throw "La carpeta del servidor debe estar en main." }
    $dirty = @(& git status --porcelain)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count) { throw "Hay cambios locales sin commit. No se reemplazarán." }
    $env:GIT_TERMINAL_PROMPT = "0"
    $env:GCM_INTERACTIVE = "Never"
    Invoke-Checked git @("fetch", "--no-tags", "origin", "+refs/heads/main:refs/remotes/origin/main")
    $target = (& git rev-parse refs/remotes/origin/main).Trim()
    $current = (& git rev-parse HEAD).Trim()
    if ($target -notmatch "^[a-f0-9]{40}$") { throw "Commit remoto inválido." }
    & git merge-base --is-ancestor $current $target
    $fastForward = $LASTEXITCODE -eq 0
    $stateFile = Join-Path $control "state.json"
    $state = if (Test-Path -LiteralPath $stateFile) { Get-Content -Raw -LiteralPath $stateFile | ConvertFrom-Json } else { $null }
    $applied = if ($state) { $state.commit } else { "" }
    $needsDeploy = Get-DeploymentDecision -Current $current -Target $target -Applied $applied -Clean $true -FastForward $fastForward
    if (-not $needsDeploy) { Write-Output "Sin cambios nuevos en main."; return }
    $apps = @(Get-Pm2Apps)
    $names = @("centralopues-web", "centralopues-worker", "centralopues-storefront")
    $existing = @($apps | Where-Object { $_.name -in $names })
    foreach ($name in $names) {
      if (@($existing | Where-Object { $_.name -eq $name -and $_.pm2_env.status -eq "online" }).Count -ne 1) {
        throw "El proceso $name debe existir y estar online en este PM2 antes de automatizar."
      }
    }
    if ($CheckOnly) { Write-Output "Comprobación correcta. Se desplegaría $target; no se compiló ni reinició nada."; return }
    $attemptFile = Join-Path $control "last-attempt.json"
    if (Test-Path -LiteralPath $attemptFile) {
      $lastAttempt = Get-Content -Raw -LiteralPath $attemptFile | ConvertFrom-Json
      if ($lastAttempt.commit -eq $target -and [DateTimeOffset]::Parse($lastAttempt.at).AddMinutes(30) -gt [DateTimeOffset]::UtcNow) {
        Write-Output "Último intento reciente; próximo reintento después de 30 minutos."; return
      }
    }
    Write-DeployJson $attemptFile @{ commit = $target; at = [DateTimeOffset]::UtcNow.ToString("o") }
    $tracked = @(& git ls-tree -r --name-only $target)
    if ($LASTEXITCODE -ne 0) { throw "No se pudo revisar el commit." }
    if (@($tracked | Where-Object { $_ -match '(^|/)\.env($|\.)' -and $_ -notmatch '\.env\.example$' }).Count) {
      throw "El commit incluye archivos .env privados. Retíralos del repositorio."
    }
    $releases = Join-Path $control "releases"
    New-Item -ItemType Directory -Force -Path $releases | Out-Null
    $release = Join-Path $releases ($target.Substring(0,12) + "-" + (Get-Date -Format "yyyyMMddHHmmss"))
    $archive = $release + ".zip"
    Invoke-Checked git @("archive", "--format=zip", "--output=$archive", $target)
    Expand-Archive -LiteralPath $archive -DestinationPath $release
    Remove-Item -LiteralPath $archive
    foreach ($relative in @(".env", ".env.local", "apps\storefront\.env.local")) {
      $source = Join-Path $root $relative
      if (Test-Path -LiteralPath $source) { Copy-Item -LiteralPath $source -Destination (Join-Path $release $relative) }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $release ".env"))) { throw "Falta .env del servidor." }
    $storage = Join-Path $root "storage"
    New-Item -ItemType Directory -Force -Path $storage | Out-Null
    New-Item -ItemType Junction -Path (Join-Path $release "storage") -Target $storage | Out-Null
    Set-Location -LiteralPath $release
    $env:NODE_ENV = "development"
    Invoke-Checked $npm @("ci", "--ignore-scripts", "--no-audit", "--no-fund")
    Invoke-Checked $script:Node @("node_modules/prisma/build/index.js", "generate")
    Invoke-Checked $npm @("test")
    # Both apps currently share pinned Next/React dependencies from the root lockfile.
    # A storefront-specific lockfile takes precedence if added later.
    $store = Join-Path $release "apps\storefront"
    if (Test-Path -LiteralPath (Join-Path $store "package-lock.json")) {
      Push-Location -LiteralPath $store
      try { Invoke-Checked $npm @("ci", "--ignore-scripts", "--no-audit", "--no-fund") } finally { Pop-Location }
    }
    $env:NODE_ENV = "production"
    $env:NEXT_DIST_DIR = ".next-auto-release"
    $env:CENTRALOPUES_API_ORIGIN = "http://127.0.0.1:3100"
    Invoke-Checked $script:Node @("node_modules/next/dist/bin/next", "build")
    Push-Location -LiteralPath $store
    try { Invoke-Checked $script:Node @((Join-Path $release "node_modules/next/dist/bin/next"), "build") } finally { Pop-Location }
    $env:BACKUP_DIRECTORY = Join-Path $root "backups"
    Invoke-Checked $script:Node @("scripts/backup-mysql.mjs")
    # Recheck local work before switching; never discard changes made during the build.
    Push-Location -LiteralPath $root
    try {
      if (@(& git status --porcelain).Count -or (& git rev-parse HEAD).Trim() -ne $current) { throw "La carpeta local cambió durante la compilación. No se activará la versión." }
    } finally { Pop-Location }
    $rollback = @{ apps = @($existing | ForEach-Object {
      @{ name = $_.name; cwd = $_.pm2_env.pm_cwd; script = $_.pm2_env.pm_exec_path; args = $_.pm2_env.args; interpreter = $_.pm2_env.exec_interpreter; env = $_.pm2_env.env; autorestart = $true }
    }) }
    $rollbackFile = Join-Path $control "rollback.json"
    Write-DeployJson $rollbackFile $rollback
    $newApps = @()
    foreach ($old in $existing) {
      $appEnv = @{}
      foreach ($property in $old.pm2_env.env.PSObject.Properties) { $appEnv[$property.Name] = $property.Value }
      $appEnv.NODE_ENV = "production"; $appEnv.NEXT_DIST_DIR = ".next-auto-release"
      $appEnv.CENTRALOPUES_API_ORIGIN = "http://127.0.0.1:3100"
      $appCwd = if ($old.name -eq "centralopues-storefront") { $store } else { $release }
      $scriptPath = if ($old.name -eq "centralopues-worker") { Join-Path $release "scripts\run-tsx.cjs" } else { Join-Path $release "node_modules\next\dist\bin\next" }
      $appArgs = switch ($old.name) {
        "centralopues-web" { "start -p 3100" }
        "centralopues-storefront" { "start -p 3200" }
        "centralopues-worker" { "--env-file=.env scripts/job-worker.ts" }
      }
      $newApps += @{ name = $old.name; cwd = $appCwd; script = $scriptPath; args = $appArgs; interpreter = $script:Node; env = $appEnv; autorestart = $true; restart_delay = 3000 }
    }
    $activeFile = Join-Path $control "candidate.json"
    Write-DeployJson $activeFile @{ apps = $newApps }
    $switched = $false
    try {
      $switched = $true
      foreach ($name in $names) { Invoke-Checked $script:Node @($Pm2Cli, "stop", $name) }
      Invoke-Checked $script:Node @("node_modules/prisma/build/index.js", "migrate", "deploy")
      foreach ($name in $names) { Invoke-Checked $script:Node @($Pm2Cli, "delete", $name) }
      Invoke-Checked $script:Node @($Pm2Cli, "start", $activeFile)
      Wait-Healthy "http://127.0.0.1:3100/api/health" -JsonHealth
      Wait-Healthy "http://127.0.0.1:3200/"
      $running = @(Get-Pm2Apps)
      foreach ($name in $names) {
        if (-not ($running | Where-Object { $_.name -eq $name -and $_.pm2_env.status -eq "online" })) { throw "$name no está online." }
      }
      Set-Location -LiteralPath $root
      Invoke-Checked git @("merge", "--ff-only", $target)
      Invoke-Checked $script:Node @($Pm2Cli, "save")
      Write-DeployJson $stateFile @{ commit = $target; release = $release; deployedAt = [DateTimeOffset]::UtcNow.ToString("o") }
      Write-Output "DESPLIEGUE CORRECTO: $target"
    } catch {
      $failure = $_
      if ($switched) {
        Write-Warning "Activación fallida. Restaurando los procesos anteriores; la base de datos no se revierte automáticamente."
        foreach ($name in $names) { & $script:Node $Pm2Cli delete $name | Out-Null }
        Invoke-Checked $script:Node @($Pm2Cli, "start", $rollbackFile)
        Invoke-Checked $script:Node @($Pm2Cli, "save")
      }
      throw $failure
    }
  } catch {
    Write-Output ("ERROR: " + $_.Exception.Message)
    throw
  } finally {
    Set-Location $previousLocation
    $env:NEXT_DIST_DIR = $previousDist; $env:NODE_ENV = $previousNodeEnv
    $env:BACKUP_DIRECTORY = $previousBackup; $env:CENTRALOPUES_API_ORIGIN = $previousOrigin
    if ($transcript) { Stop-Transcript | Out-Null }
    if ($lock) { $lock.Dispose() }
  }
}
if ($MyInvocation.InvocationName -ne ".") {
  try { Invoke-Deploy } catch { Write-Error $_; exit 1 }
}
