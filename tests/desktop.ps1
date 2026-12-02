param([string]$Installer)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Installer) { $Installer = Join-Path $root 'dist\RickysMeatShop-Setup-1.1.0-x64.exe' }
$installedKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{BA5C3877-E9C2-41FC-97C1-46D872D0D61D}_is1'
if (Test-Path $installedKey) { throw 'An installed desktop app already exists for this user. Run this test in a separate Windows account.' }
$testRoot = Join-Path $root ('.local\desktop-test-' + [Guid]::NewGuid().ToString('N'))
$installRoot = Join-Path $testRoot 'Installed App With Spaces'
New-Item -ItemType Directory -Path $testRoot | Out-Null
$env:RMT_DESKTOP_DATA_DIR = Join-Path $testRoot 'Shop Data'
$env:RMT_DESKTOP_PORT = '3048'
$savedPath = $env:PATH
$env:PATH = "$env:SystemRoot\System32;$env:SystemRoot\System32\WindowsPowerShell\v1.0"
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$base = 'http://127.0.0.1:3048'
function Assert-True($Condition, $Message) { if (-not $Condition) { throw $Message } }
function Run-Installer {
  $process = Start-Process -FilePath $Installer -ArgumentList @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOICONS', '/TASKS="!desktopicon"', ('/DIR="' + $installRoot + '"')) -WindowStyle Hidden -Wait -PassThru
  return $process.ExitCode
}
try {
  Assert-True ((Run-Installer) -eq 0) 'Installation failed'
  Assert-True (Test-Path -LiteralPath (Join-Path $installRoot 'runtime\node.exe')) 'Bundled runtime missing'
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $installRoot '.local\auth.json'))) 'Private credentials were packaged'
  . "$installRoot\desktop\environment.ps1"
  . "$installRoot\desktop\account.ps1"
  Save-DesktopAccount 'desktop-test' 'desktop-test-password'
  & $powershell -NoProfile -ExecutionPolicy Bypass -File "$installRoot\desktop\start.ps1" -NoBrowser
  Assert-True ($LASTEXITCODE -eq 0) 'Bundled launcher failed without Node in PATH'
  $health = Invoke-RestMethod "$base/api/health"
  Assert-True ($health.ready -and $health.storage -eq 'sqlite') 'SQLite readiness check failed'
  $firstPid = (Get-Content -LiteralPath $pidFile -Raw | ConvertFrom-Json).pid
  & $powershell -NoProfile -ExecutionPolicy Bypass -File "$installRoot\desktop\start.ps1" -NoBrowser
  Assert-True ($firstPid -eq (Get-Content -LiteralPath $pidFile -Raw | ConvertFrom-Json).pid) 'Repeated launch created another process'
  $headers = @{ Origin = $base }
  Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json' -Headers $headers -Body '{"username":"desktop-test","password":"desktop-test-password"}' -SessionVariable session | Out-Null
  $state = Invoke-RestMethod "$base/api/state" -WebSession $session
  Assert-True ($state.state.inventory.Count -eq 0) 'New install must start empty'
  $payload = @{ state = @{ inventory = @(@{ id = 'desktop-test'; name = 'KASIM'; kgs = 12 }); logs = @(); workbookArchives = @() }; revision = 0 } | ConvertTo-Json -Depth 8
  Invoke-RestMethod "$base/api/state" -Method Put -ContentType 'application/json' -Headers $headers -Body $payload -WebSession $session | Out-Null
  Assert-True ((Run-Installer) -ne 0) 'Installer must block updates while the app is running'
  & $powershell -NoProfile -ExecutionPolicy Bypass -File "$installRoot\desktop\stop.ps1" -Quiet
  Assert-True ($LASTEXITCODE -eq 0) 'Stop utility failed'
  $authHash = (Get-FileHash -LiteralPath $authFile).Hash
  Assert-True ((Run-Installer) -eq 0) 'Reinstallation failed'
  Assert-True ((Get-FileHash -LiteralPath $authFile).Hash -eq $authHash) 'Reinstallation changed credentials'
  & $powershell -NoProfile -ExecutionPolicy Bypass -File "$installRoot\desktop\start.ps1" -NoBrowser
  Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json' -Headers $headers -Body '{"username":"desktop-test","password":"desktop-test-password"}' -SessionVariable session | Out-Null
  $state = Invoke-RestMethod "$base/api/state" -WebSession $session
  Assert-True ($state.state.inventory[0].kgs -eq 12) 'Reinstallation lost saved inventory'
  & $powershell -NoProfile -ExecutionPolicy Bypass -File "$installRoot\desktop\stop.ps1" -Quiet
  $uninstall = Start-Process -FilePath "$installRoot\unins000.exe" -ArgumentList @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') -WindowStyle Hidden -Wait -PassThru
  Assert-True ($uninstall.ExitCode -eq 0) 'Uninstall failed'
  Assert-True (Test-Path -LiteralPath (Join-Path $env:RMT_DESKTOP_DATA_DIR 'shop.sqlite')) 'Uninstall deleted saved data'
  Assert-True (Test-Path -LiteralPath $authFile) 'Uninstall deleted login account'
  Write-Output 'PASS: EXE install, account creation, bundled launch with restricted PATH, repeat launch, running-update guard, reinstall preservation, restart persistence, stop and uninstall preservation.'
} finally {
  $env:PATH = $savedPath
  if (Test-Path -LiteralPath "$installRoot\desktop\stop.ps1") { & $powershell -NoProfile -ExecutionPolicy Bypass -File "$installRoot\desktop\stop.ps1" -Quiet }
  if (Test-Path -LiteralPath "$installRoot\unins000.exe") { Start-Process -FilePath "$installRoot\unins000.exe" -ArgumentList @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') -WindowStyle Hidden -Wait }
  Write-Output "Test files retained for inspection: $testRoot"
}
