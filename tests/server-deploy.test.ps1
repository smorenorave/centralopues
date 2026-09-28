$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
foreach ($file in @("scripts/server-deploy.ps1", "scripts/install-server-updater.ps1")) {
  $tokens = $null; $errors = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile((Join-Path $root $file), [ref]$tokens, [ref]$errors)
  if ($errors.Count) { throw ($errors | Out-String) }
}
. (Join-Path $root "scripts/server-deploy.ps1")
if (Get-DeploymentDecision -Current a -Target a -Applied a -Clean $true -FastForward $true) { throw "No debe desplegar un commit ya aplicado." }
if (-not (Get-DeploymentDecision -Current a -Target b -Applied a -Clean $true -FastForward $true)) { throw "Debe desplegar un commit nuevo." }
if (-not (Get-DeploymentDecision -Current a -Target a -Applied "" -Clean $true -FastForward $true)) { throw "La primera ejecución debe desplegar." }
foreach ($case in @(@{ Clean = $false; FastForward = $true }, @{ Clean = $true; FastForward = $false })) {
  $rejected = $false
  try { [void](Get-DeploymentDecision -Current a -Target b -Applied a @case) } catch { $rejected = $true }
  if (-not $rejected) { throw "Debe bloquear cambios locales o divergencias." }
}
Write-Output "PASS: sintaxis, primera versión, nueva versión, sin cambios, cambios locales y divergencia."

function Simulated-Failure { $global:LASTEXITCODE = 17 }
$failed = $false
try { Invoke-Checked Simulated-Failure @() } catch { $failed = $true }
if (-not $failed) { throw "Una compilación fallida debe interrumpir el despliegue." }
$tempFile = Join-Path ([IO.Path]::GetTempPath()) ("centralo-json-" + [Guid]::NewGuid().ToString("N") + ".json")
try {
  Write-DeployJson $tempFile @{ name = "Configuración"; apps = @(@{ name = "centralopues-web" }) }
  $bytes = [IO.File]::ReadAllBytes($tempFile)
  if ($bytes[0] -eq 239 -and $bytes[1] -eq 187 -and $bytes[2] -eq 191) { throw "PM2 debe recibir JSON sin BOM." }
  $value = ([IO.File]::ReadAllText($tempFile) | ConvertFrom-Json)
  if ($value.name -ne "Configuración") { throw "Debe conservar caracteres UTF8." }
} finally { Remove-Item -LiteralPath $tempFile -ErrorAction SilentlyContinue }
Write-Output "PASS: falla nativa interrumpe y JSON de PM2 conserva UTF8 sin BOM."