param([switch]$NoBrowser)
. "$PSScriptRoot\environment.ps1"
if (-not $NoBrowser) {
  $desktopExe = Join-Path $appRoot 'RickysMeatShop.exe'
  if (-not (Test-Path -LiteralPath $desktopExe)) { throw 'The desktop application is missing. Reinstall Ricky''s Meat Shop.' }
  Start-Process -FilePath $desktopExe -WorkingDirectory $appRoot
  exit 0
}
$locked = $false
$mutex = New-Object Threading.Mutex($false, "Local\RmtDesktopLaunch-$instanceId")
try {
  try { $locked = $mutex.WaitOne(60000) } catch [Threading.AbandonedMutexException] { $locked = $true }
  if (-not $locked) { throw 'Another startup is still in progress. Try again shortly.' }
  New-Item -ItemType Directory -Force -Path $dataRoot | Out-Null
  if (-not (Test-Path -LiteralPath $runtime)) { throw 'The bundled runtime is missing. Reinstall Ricky''s Meat Shop.' }
  $health = $null
  try { $health = Invoke-RestMethod "$baseUrl/api/health" -TimeoutSec 2 } catch {}
  if ($health -and ($health.instance -ne $instanceId -or $health.storage -ne 'sqlite')) { throw "Port $desktopPort belongs to another application. Close it before starting this installation." }
  if (-not ($health -and $health.ready)) {
    $server = Get-OwnedServer
    if (-not $server) {
      if (-not (Test-Path -LiteralPath $authFile)) {
        if ($NoBrowser) { throw 'Create the login account by opening the desktop shortcut first.' }
        & "$PSScriptRoot\setup-account.ps1"
        if (-not (Test-Path -LiteralPath $authFile)) { exit 0 }
      }
      $env:PORT = "$desktopPort"
      $env:RMT_STORAGE = 'sqlite'
      $env:RMT_DATA_DIR = $dataRoot
      $env:RMT_AUTH_FILE = $authFile
      $env:RMT_INSTANCE = $instanceId
      $server = Start-Process -FilePath $runtime -ArgumentList ('"' + (Join-Path $appRoot 'server.js') + '"') -WorkingDirectory $appRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $dataRoot 'server.log') -RedirectStandardError (Join-Path $dataRoot 'server-error.log')
      @{ pid = $server.Id; started = $server.StartTime.ToUniversalTime().Ticks.ToString() } | ConvertTo-Json | Set-Content -LiteralPath $pidFile
    }
    $ready = $false
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
      if ($server.HasExited) { throw "The sales system could not start. See $dataRoot\server-error.log" }
      try {
        $health = Invoke-RestMethod "$baseUrl/api/health" -TimeoutSec 2
        if ($health.ready -and $health.instance -eq $instanceId -and $health.storage -eq 'sqlite') { $ready = $true; break }
      } catch {}
      Start-Sleep -Milliseconds 250
    }
    if (-not $ready) { throw "Startup timed out. See $dataRoot\server-error.log" }
  }
  if (-not $NoBrowser) { Start-Process $baseUrl }
} catch {
  $failure = $_.Exception.Message
  if ($NoBrowser) { Write-Error $failure } else {
    Add-Type -AssemblyName System.Windows.Forms
    [Windows.Forms.MessageBox]::Show($failure, "Ricky's Meat Shop - startup problem", 'OK', 'Error') | Out-Null
  }
  exit 1
} finally { if ($locked) { $mutex.ReleaseMutex() }; $mutex.Dispose() }
