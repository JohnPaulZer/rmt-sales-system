$ErrorActionPreference = 'Stop'
$appRoot = Split-Path -Parent $PSScriptRoot
$dataRoot = Join-Path $env:LOCALAPPDATA 'RickysMeatShop\data'
if ($env:RMT_DESKTOP_DATA_DIR) { $dataRoot = [IO.Path]::GetFullPath($env:RMT_DESKTOP_DATA_DIR) }
$desktopPort = 3210
if ($env:RMT_DESKTOP_PORT) { $desktopPort = [int]$env:RMT_DESKTOP_PORT }
if ($desktopPort -lt 1024 -or $desktopPort -gt 65535) { throw 'Invalid desktop port.' }
$runtime = Join-Path $appRoot 'runtime\node.exe'
$authFile = Join-Path $dataRoot 'auth.json'
$pidFile = Join-Path $dataRoot 'server-process.json'
$baseUrl = "http://127.0.0.1:$desktopPort"
$sha = [Security.Cryptography.SHA256]::Create()
try { $instanceId = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($dataRoot.ToLowerInvariant())))).Replace('-', '').Substring(0, 24) }
finally { $sha.Dispose() }

function Get-OwnedServer {
  if (-not (Test-Path -LiteralPath $pidFile)) { return $null }
  $record = Get-Content -LiteralPath $pidFile -Raw | ConvertFrom-Json
  $process = Get-Process -Id $record.pid -ErrorAction SilentlyContinue
  if ($process -and $process.Path -eq $runtime -and $process.StartTime.ToUniversalTime().Ticks.ToString() -eq $record.started) { return $process }
  return $null
}
