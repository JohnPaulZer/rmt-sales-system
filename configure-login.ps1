$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$username = Read-Host 'Login username'
$securePassword = Read-Host 'Login password (at least 8 characters)' -AsSecureString
$credential = New-Object System.Management.Automation.PSCredential($username, $securePassword)
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
@{ username = $username; password = $credential.GetNetworkCredential().Password } | ConvertTo-Json -Compress | node -e "const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8')); require('./auth').saveCredentials(input.username, input.password);"
if ($LASTEXITCODE -ne 0) { throw 'The login account could not be saved.' }
Write-Host 'Login account saved. Restart the sales server to apply the change.'
