$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Desktop')) "Ricky's Meat Shop.lnk"
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $PSScriptRoot 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $shortcut.TargetPath)) { throw 'Run npm ci before creating the desktop shortcut.' }
$shortcut.Arguments = '"' + $PSScriptRoot + '" --source'
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.Description = 'Open the desktop sales application with the existing MongoDB records.'
$shortcut.IconLocation = (Join-Path $PSScriptRoot 'assets\icon.ico') + ',0'
$shortcut.Save()
Write-Host "Desktop shortcut created: $shortcutPath"
