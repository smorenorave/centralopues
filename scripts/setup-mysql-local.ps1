param(
  [string]$MySqlExe = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe",
  [string]$Database = "centro_operaciones",
  [string]$AppUser = "centro_app"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path -LiteralPath $MySqlExe)) { throw "No se encontró mysql.exe en $MySqlExe" }
if ($Database -notmatch '^[a-zA-Z0-9_]+$' -or $AppUser -notmatch '^[a-zA-Z0-9_]+$') { throw "El nombre de base de datos o usuario no es válido." }

function Read-PlainSecret([string]$Prompt) {
  $secure = Read-Host $Prompt -AsSecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

$rootPassword = Read-PlainSecret "Contraseña del usuario root de MySQL"
$appPassword = Read-PlainSecret "Nueva contraseña para el usuario $AppUser (mínimo 12 caracteres)"
if ($appPassword.Length -lt 12) { throw "La contraseña del usuario de la aplicación debe tener al menos 12 caracteres." }
$sqlPassword = $appPassword.Replace("'", "''")
$sql = @"
CREATE DATABASE IF NOT EXISTS ``$Database`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$AppUser'@'localhost' IDENTIFIED BY '$sqlPassword';
ALTER USER '$AppUser'@'localhost' IDENTIFIED BY '$sqlPassword';
GRANT ALL PRIVILEGES ON ``$Database``.* TO '$AppUser'@'localhost';
CREATE USER IF NOT EXISTS '$AppUser'@'127.0.0.1' IDENTIFIED BY '$sqlPassword';
ALTER USER '$AppUser'@'127.0.0.1' IDENTIFIED BY '$sqlPassword';
GRANT ALL PRIVILEGES ON ``$Database``.* TO '$AppUser'@'127.0.0.1';
FLUSH PRIVILEGES;
"@

$startInfo = [Diagnostics.ProcessStartInfo]::new()
$startInfo.FileName = $MySqlExe
$startInfo.Arguments = "--protocol=TCP -h 127.0.0.1 -P 3306 -u root"
$startInfo.UseShellExecute = $false
$startInfo.RedirectStandardInput = $true
$startInfo.RedirectStandardOutput = $true
$startInfo.RedirectStandardError = $true
$startInfo.CreateNoWindow = $true
$startInfo.Environment["MYSQL_PWD"] = $rootPassword
$process = [Diagnostics.Process]::new()
$process.StartInfo = $startInfo
$null = $process.Start()
$process.StandardInput.WriteLine($sql)
$process.StandardInput.Close()
$process.WaitForExit()
if ($process.ExitCode -ne 0) { throw "MySQL no pudo crear la base de datos: $($process.StandardError.ReadToEnd())" }

$encodedPassword = [Uri]::EscapeDataString($appPassword)
$databaseUrl = "mysql://${AppUser}:${encodedPassword}@127.0.0.1:3306/${Database}"
$envPath = Join-Path $PSScriptRoot "..\.env"
$content = if (Test-Path -LiteralPath $envPath) { Get-Content -Raw -LiteralPath $envPath } else { "" }
$line = "DATABASE_URL=`"$databaseUrl`""
if ($content -match '(?m)^DATABASE_URL=.*$') { $content = $content -replace '(?m)^DATABASE_URL=.*$', $line }
else { $content = "$line`r`n$content" }
[IO.File]::WriteAllText([IO.Path]::GetFullPath($envPath), $content)
Write-Host "Base de datos y usuario MySQL creados. DATABASE_URL fue actualizada en .env." -ForegroundColor Green
Write-Host "Siguiente paso: npm run db:deploy" -ForegroundColor Cyan
