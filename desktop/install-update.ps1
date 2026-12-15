param([Parameter(Mandatory=$true)][string]$RequestFile)
$ErrorActionPreference = 'Stop'
$request = Get-Content -LiteralPath $RequestFile -Raw | ConvertFrom-Json
try {
    # Wait for the app and its owned database to exit before replacing program files.
    $parent = Get-Process -Id $request.pid -ErrorAction SilentlyContinue
    if ($parent -and -not $parent.WaitForExit(60000)) { throw 'The app did not close. Reopen it and try the update again.' }
    if ((Get-FileHash -LiteralPath $request.installer -Algorithm SHA256).Hash.ToLowerInvariant() -ne $request.sha256) { throw 'Installer verification failed. Reopen the app and download the update again.' }
    $arguments = @('/SP-', '/SILENT', '/NORESTART', '/SUPPRESSMSGBOXES', ('/DIR="' + $request.installDir + '"'), ('/LOG="' + $request.log + '"'))
    $setup = Start-Process -FilePath $request.installer -ArgumentList $arguments -WindowStyle Hidden -PassThru -Wait
    if ($setup.ExitCode -ne 0) { throw "The update installer failed (code $($setup.ExitCode)). See $($request.log)." }
    Remove-Item -LiteralPath $request.installer -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $RequestFile -ErrorAction SilentlyContinue
    Start-Process -FilePath (Join-Path $request.installDir 'RickysMeatShop.exe') -WorkingDirectory $request.installDir -WindowStyle Hidden
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    [void][Windows.Forms.MessageBox]::Show($_.Exception.Message, "Ricky's Meat Shop - update failed", 'OK', 'Error')
}
