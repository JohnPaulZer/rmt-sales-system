param([switch]$CheckOnly, [switch]$Quiet)
. "$PSScriptRoot\environment.ps1"
$desktopExe = Join-Path $appRoot 'RickysMeatShop.exe'
$windows = @(Get-Process -Name 'RickysMeatShop' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $desktopExe })
$server = Get-OwnedServer
if ($CheckOnly) { if ($server -or $windows.Count) { exit 1 }; exit 0 }
foreach ($desktopWindow in $windows) {
  if ($desktopWindow.MainWindowHandle -ne 0) {
    [void]$desktopWindow.CloseMainWindow()
    if (-not $desktopWindow.WaitForExit(15000)) { exit 1 }
  }
}
if (-not $server) { exit 0 }
if (-not $Quiet) {
  Add-Type -AssemblyName System.Windows.Forms
  $answer = [Windows.Forms.MessageBox]::Show('Log out and close the sales tabs first so all changes are saved. Stop the sales system now?', "Ricky's Meat Shop", 'YesNo', 'Question')
  if ($answer -ne 'Yes') { exit 0 }
}
$server.Kill(); $server.WaitForExit()
Remove-Item -LiteralPath $pidFile -ErrorAction SilentlyContinue
