function Save-DesktopAccount([string]$Username, [string]$Password) {
  $info = New-Object Diagnostics.ProcessStartInfo
  $info.FileName = $runtime
  $info.Arguments = '"' + (Join-Path $PSScriptRoot 'save-account.cjs') + '"'
  $info.UseShellExecute = $false; $info.CreateNoWindow = $true
  $info.RedirectStandardInput = $true; $info.RedirectStandardError = $true
  $info.EnvironmentVariables['RMT_AUTH_FILE'] = $authFile
  $writer = [Diagnostics.Process]::Start($info)
  try {
    # Explicit UTF-8 works on Windows PowerShell 5.1, including non-ASCII credentials.
    $inputWriter = New-Object IO.StreamWriter($writer.StandardInput.BaseStream, (New-Object Text.UTF8Encoding($false)))
    $inputWriter.WriteLine((@{ username = $Username; password = $Password } | ConvertTo-Json -Compress))
    $inputWriter.Close()
    $details = $writer.StandardError.ReadToEnd(); $writer.WaitForExit()
    if ($writer.ExitCode -ne 0) { throw 'Unable to save the account. Check the login details and that the Windows profile folder is writable.' }
  } finally { $writer.Dispose() }
}
