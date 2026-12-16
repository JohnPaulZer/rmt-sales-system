param([Parameter(Mandatory=$true)][string]$RequestFile, [switch]$Launch)
$ErrorActionPreference = 'Stop'
$request = Get-Content -LiteralPath $RequestFile -Raw -Encoding UTF8 | ConvertFrom-Json
$ready = $RequestFile + '.ready'
$approved = $RequestFile + '.install'
$helperLog = Join-Path (Split-Path -Parent $request.log) 'helper.log'
function Write-UpdateLog([string]$Message) {
    Add-Content -LiteralPath $helperLog -Encoding UTF8 -Value "$(Get-Date -Format o) $Message" -ErrorAction SilentlyContinue
}
if ($Launch) {
    # Start an independent worker with a normal PowerShell host. A process
    # started directly by Node on Windows may be terminated when Node exits.
    $arguments = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
        ('"' + $PSCommandPath + '"'), '-RequestFile', ('"' + $RequestFile + '"'))
    $worker = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $arguments -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(25)
    while (-not (Test-Path -LiteralPath $ready)) {
        if ($worker.HasExited) { throw "Update worker exited before startup (code $($worker.ExitCode))." }
        if ([DateTime]::UtcNow -ge $deadline) { throw 'Update worker startup timed out.' }
        Start-Sleep -Milliseconds 100
    }
    exit 0
}
try {
    # Wait for the app and its owned database to exit before replacing program files.
    $parent = Get-Process -Id $request.pid -ErrorAction SilentlyContinue
    if (-not $parent) { throw 'The app closed before the update helper started.' }
    [void]$parent.Handle
    Write-UpdateLog "Waiting for the shop to close (PID $($request.pid))."
    [IO.File]::WriteAllText($ready, 'ready')
    if (-not $parent.WaitForExit(60000)) { throw 'The app did not close. Try the update again.' }
    if (-not (Test-Path -LiteralPath $approved)) { exit 1 }
    Write-UpdateLog 'Checking the downloaded installer.'
    if ((Get-FileHash -LiteralPath $request.installer -Algorithm SHA256).Hash.ToLowerInvariant() -ne $request.sha256) { throw 'Installer verification failed. Reopen the app and download the update again.' }
    $arguments = @('/SP-', '/SILENT', '/NORESTART', '/SUPPRESSMSGBOXES', ('/DIR="' + $request.installDir + '"'), ('/LOG="' + $request.log + '"'))
    Write-UpdateLog 'Starting setup.'
    $setup = Start-Process -FilePath $request.installer -ArgumentList $arguments -WindowStyle Normal -PassThru -Wait
    if ($setup.ExitCode -ne 0) { throw "The update installer failed (code $($setup.ExitCode)). See $($request.log)." }
    Write-UpdateLog 'Setup finished. Reopening the shop.'
    Start-Process -FilePath (Join-Path $request.installDir 'RickysMeatShop.exe') -WorkingDirectory $request.installDir -WindowStyle Normal
    Remove-Item -LiteralPath $request.installer -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $RequestFile -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $approved -ErrorAction SilentlyContinue
} catch {
    Write-UpdateLog $_.Exception.Message
    if (-not (Test-Path -LiteralPath $approved)) { exit 1 }
    Add-Type -AssemblyName System.Windows.Forms
    [void][Windows.Forms.MessageBox]::Show($_.Exception.Message, "Ricky's Meat Shop - update failed", 'OK', 'Error')
    exit 1
}
