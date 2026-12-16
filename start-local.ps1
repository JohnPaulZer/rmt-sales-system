param(
  [switch]$Background,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$localDirectory = Join-Path $PSScriptRoot '.local'
$mutex = $null
$locked = $false

function Test-LocalPort([int]$Port) {
  $connection = New-Object System.Net.Sockets.TcpClient
  try {
    $pending = $connection.BeginConnect('127.0.0.1', $Port, $null, $null)
    if (-not $pending.AsyncWaitHandle.WaitOne(500)) { return $false }
    $connection.EndConnect($pending)
    return $true
  } catch { return $false }
  finally { $connection.Dispose() }
}

function Test-AppReady {
  try {
    $page = Invoke-WebRequest -Uri "$probeUrl/sales.html" -UseBasicParsing -TimeoutSec 5
    if (-not $page.Content.Contains("<title>Ricky's Meat Shop | Inventory &amp; Sales</title>")) { return $false }
    # This read also confirms MongoDB is available before opening the browser.
    $data = Invoke-RestMethod -Uri "$probeUrl/api/health" -TimeoutSec 6
    return ($data.app -eq 'rmt-sales' -and $data.ready -eq $true -and $data.version -eq $expectedVersion -and $data.businessState -eq $true)
  } catch { return $false }
}

try {
  New-Item -ItemType Directory -Force -Path $localDirectory | Out-Null
  $port = 3000
  if ($env:PORT) { $port = [int]$env:PORT }
  if ($port -lt 1 -or $port -gt 65535) { throw 'PORT must be between 1 and 65535.' }
  $url = "http://localhost:$port"
  $probeUrl = "http://127.0.0.1:$port"
  $expectedVersion = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json).version

  if ($Background) {
    # Serialize repeated clicks so they cannot start duplicate servers.
    $mutex = New-Object System.Threading.Mutex($false, "Local\RmtSalesLauncher-$port")
    try { $locked = $mutex.WaitOne(60000) }
    catch [System.Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw 'Another launch is still starting. Please try again shortly.' }
    if (Test-LocalPort $port) {
      if (Test-AppReady) {
        if (-not $NoBrowser) { Start-Process $url }
        exit 0
      }
      # Source windows close independently of their server. Replace an outdated
      # server only when this exact workspace's Node process owns the local port.
      $health = Invoke-RestMethod -Uri "$probeUrl/api/health" -TimeoutSec 6
      if ($health.app -ne 'rmt-sales' -or ($health.version -eq $expectedVersion -and $health.businessState -eq $true)) {
        throw "Port $port is in use, but the sales app and database are not ready. Check the existing server and MongoDB."
      }
      $owners = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
      $serverPath = Join-Path $PSScriptRoot 'server.js'
      if ($owners.Count -ne 1) { throw 'Cannot identify the old app server safely. Close the previous server and try again.' }
      $ownedServer = Get-CimInstance Win32_Process -Filter "ProcessId = $($owners[0])"
      $serverArgument = [regex]::Match($ownedServer.CommandLine, '"([^"\r\n]+[\\/]server\.js)"').Groups[1].Value
      $argumentPath = if ($serverArgument) { (Get-Item -LiteralPath $serverArgument -ErrorAction SilentlyContinue).FullName } else { $null }
      if ($ownedServer.Name -ne 'node.exe' -or $argumentPath -ne (Get-Item -LiteralPath $serverPath).FullName) {
        throw 'Another application owns the app port. Close that application before starting this shop.'
      }
      Stop-Process -Id $ownedServer.ProcessId -ErrorAction Stop
      for ($attempt = 0; $attempt -lt 30 -and (Test-LocalPort $port); $attempt++) { Start-Sleep -Milliseconds 100 }
      if (Test-LocalPort $port) { throw 'The previous app server has not stopped. Try again shortly.' }
    }
  }

  $node = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $node) { throw 'Node.js is missing. Install Node.js, then open the launcher again.' }
  if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules\express\package.json')) -or
      -not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules\mongodb\package.json'))) {
    throw 'App dependencies are missing. Run npm install in the project folder once, then open the launcher again.'
  }

  if (-not $env:MONGODB_URI -and -not (Test-LocalPort 27017)) {
    $mongoBinary = $null
    foreach ($candidate in (Get-ChildItem 'C:\Program Files\MongoDB\Server\*\bin\mongod.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending)) {
      & $candidate.FullName --version | Out-Null
      if ($LASTEXITCODE -eq 0) { $mongoBinary = $candidate; break }
    }
    if (-not $mongoBinary) { throw 'Install MongoDB Community Server first.' }
    $dataDirectory = Join-Path $localDirectory 'mongodb'
    New-Item -ItemType Directory -Force -Path $dataDirectory | Out-Null
    $logPath = Join-Path $localDirectory 'mongodb.log'
    $mongoProcess = Start-Process -FilePath $mongoBinary.FullName -ArgumentList @('--dbpath', ('"' + $dataDirectory + '"'), '--logpath', ('"' + $logPath + '"'), '--logappend', '--bind_ip', '127.0.0.1', '--port', '27017') -WindowStyle Hidden -PassThru
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
      if (Test-LocalPort 27017) { break }
      if ($mongoProcess.HasExited) { throw "MongoDB could not start. See $logPath" }
      Start-Sleep -Seconds 1
    }
    if (-not (Test-LocalPort 27017)) { throw "MongoDB did not become ready. See $logPath" }
  }

  if ($Background) {
    $server = Start-Process -FilePath $node.Source -ArgumentList ('"' + (Join-Path $PSScriptRoot 'server.js') + '"') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $localDirectory 'server.log') -RedirectStandardError (Join-Path $localDirectory 'server-error.log') -PassThru
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
      if ($server.HasExited) { throw 'The sales server could not start. See .local\server-error.log in the project folder.' }
      if (Test-AppReady) { $ready = $true; break }
      Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'The app did not become ready. See .local\server-error.log in the project folder.' }
    if (-not $NoBrowser) { Start-Process $url }
  } else {
    & $node.Source (Join-Path $PSScriptRoot 'server.js')
    exit $LASTEXITCODE
  }
} catch {
  $message = $_.Exception.Message
  try { $message | Set-Content -LiteralPath (Join-Path $localDirectory 'launcher-error.log') } catch {}
  if ($Background -and -not $NoBrowser) {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show($message, 'Ricky''s Meat Shop - startup problem', 'OK', 'Error') | Out-Null
  } else { Write-Host $message -ForegroundColor Red }
  exit 1
} finally {
  if ($locked) { $mutex.ReleaseMutex() }
  if ($mutex) { $mutex.Dispose() }
}
