param([switch]$CheckOnly, [switch]$Quiet)
. "$PSScriptRoot\environment.ps1"
$server = Get-OwnedServer
if ($CheckOnly) { if ($server) { exit 1 }; exit 0 }
if (-not $server) { exit 0 }
if (-not $Quiet) {
  Add-Type -AssemblyName System.Windows.Forms
  $answer = [Windows.Forms.MessageBox]::Show('Log out and close the sales tabs first so all changes are saved. Stop the sales system now?', "Ricky's Meat Shop", 'YesNo', 'Question')
  if ($answer -ne 'Yes') { exit 0 }
}
$server.Kill(); $server.WaitForExit()
Remove-Item -LiteralPath $pidFile -ErrorAction SilentlyContinue
