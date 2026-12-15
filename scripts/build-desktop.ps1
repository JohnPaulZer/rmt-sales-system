param([string]$IsccPath, [string]$NodeVersion = 'v24.23.0')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
if (-not $IsccPath) { $IsccPath = Join-Path $root '.local\build-tools\inno\ISCC.exe' }
if (-not (Test-Path -LiteralPath $IsccPath)) { throw 'Install Inno Setup and supply -IsccPath with the full path to ISCC.exe. See README.md.' }
if ($NodeVersion -notmatch '^v24\.\d+\.\d+$') { throw 'Use a Node.js 24 LTS version, for example v24.23.0.' }
$cache = Join-Path $root ".local\build-tools\$NodeVersion"
New-Item -ItemType Directory -Force -Path $cache | Out-Null
$archive = Join-Path $cache 'node.zip'
$filename = "node-$NodeVersion-win-x64.zip"
$sums = Join-Path $cache 'SHASUMS256.txt'
if (-not (Test-Path -LiteralPath $archive)) { Invoke-WebRequest "https://nodejs.org/dist/$NodeVersion/$filename" -OutFile $archive }
Invoke-WebRequest "https://nodejs.org/dist/$NodeVersion/SHASUMS256.txt" -OutFile $sums
$hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
if (-not (Select-String -LiteralPath $sums -SimpleMatch "$hash  $filename")) { throw 'Node.js archive failed SHA-256 verification.' }
if (-not (Test-Path -LiteralPath (Join-Path $cache "node-$NodeVersion-win-x64\node.exe"))) { Expand-Archive -LiteralPath $archive -DestinationPath $cache }
& npm.cmd run build:css
if ($LASTEXITCODE -ne 0) { throw 'Stylesheet build failed.' }
$stage = Join-Path $root ('.local\desktop-build-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
# Explicit allowlist: never ship this computer's credentials, browser data, or database.
foreach ($file in @('sales.html', 'server.js', 'storage.js', 'settings.js', 'auth.js', 'package.json', 'package-lock.json', 'README.md', 'README-DESKTOP-OFFLINE.md')) { Copy-Item -LiteralPath (Join-Path $root $file) -Destination $stage }
foreach ($folder in @('assets', 'css', 'js', 'desktop')) { Copy-Item -LiteralPath (Join-Path $root $folder) -Destination $stage -Recurse }
Push-Location -LiteralPath $stage
try { & npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund; if ($LASTEXITCODE -ne 0) { throw 'Production dependencies could not be packaged.' } }
finally { Pop-Location }
$runtimeDir = Join-Path $stage 'runtime'
New-Item -ItemType Directory -Path $runtimeDir | Out-Null
foreach ($file in @('node.exe', 'LICENSE')) { Copy-Item -LiteralPath (Join-Path $cache "node-$NodeVersion-win-x64\$file") -Destination $runtimeDir }
# Electron ships its own renderer; the separate Node runtime keeps SQLite's ABI stable.
$electronDist = Join-Path $root 'node_modules\electron\dist'
if (-not (Test-Path -LiteralPath (Join-Path $electronDist 'electron.exe'))) { throw 'Electron is missing. Run npm ci first.' }
Copy-Item -Path (Join-Path $electronDist '*') -Destination $stage -Recurse
Rename-Item -LiteralPath (Join-Path $stage 'electron.exe') -NewName 'RickysMeatShop.exe'
$shellApp = Join-Path $stage 'resources\app'
New-Item -ItemType Directory -Path $shellApp -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'desktop\main.cjs') -Destination (Join-Path $shellApp 'main.cjs')
Copy-Item -LiteralPath (Join-Path $root 'desktop\run-script.cjs') -Destination (Join-Path $shellApp 'run-script.cjs')
foreach ($file in @('updater.cjs', 'preload.cjs')) { Copy-Item -LiteralPath (Join-Path $root "desktop\$file") -Destination (Join-Path $shellApp $file) }
$version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
$shellManifest = @{ name = 'rickys-meat-shop'; productName = "Ricky's Meat Shop"; version = $version; main = 'main.cjs' } | ConvertTo-Json
[IO.File]::WriteAllText((Join-Path $shellApp 'package.json'), $shellManifest)
# Preserve bundled dependency notices, plus the build-time CSS license.
Copy-Item -LiteralPath (Join-Path $root 'node_modules\tailwindcss\LICENSE') -Destination (Join-Path $stage 'css\TAILWIND-LICENSE.txt')
$version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
$electronVersion = (Get-Content (Join-Path $root 'node_modules\electron\package.json') -Raw | ConvertFrom-Json).version
@{ version = $version; electron = $electronVersion; node = $NodeVersion; nodeArchiveSHA256 = $hash; builtUTC = [DateTime]::UtcNow.ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stage 'build-info.json')
$out = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $out | Out-Null
& $IsccPath /Q "/DStageDir=$stage" "/DOutputDir=$out" "/DAppVersion=$version" (Join-Path $PSScriptRoot 'desktop.iss')
if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed.' }
$installer = Join-Path $out "RickysMeatShop-Setup-$version-x64.exe"
$installerHash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
"$installerHash  $([IO.Path]::GetFileName($installer))" | Set-Content -LiteralPath ($installer + '.sha256')
$stage | Set-Content -LiteralPath (Join-Path $root '.local\last-desktop-build.txt')
Write-Output "Installer ready: $installer"
