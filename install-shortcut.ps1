$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Desktop')) "Ricky's Meat Shop.lnk"
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shortcut.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $PSScriptRoot 'start-local.ps1') + '" -Background'
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.Description = 'Start the sales app and MongoDB, then open the browser.'
$shortcut.IconLocation = (Join-Path $PSScriptRoot 'assets\icon.ico') + ',0'
$shortcut.Save()
Write-Host "Desktop shortcut created: $shortcutPath"
