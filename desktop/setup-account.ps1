. "$PSScriptRoot\environment.ps1"
. "$PSScriptRoot\account.ps1"
if (Test-Path -LiteralPath $authFile) { return }
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object Windows.Forms.Form
$form.Text = "Ricky's Meat Shop - first-time setup"
$form.ClientSize = New-Object Drawing.Size(440, 340)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.Font = New-Object Drawing.Font('Segoe UI', 10)
$intro = New-Object Windows.Forms.Label
$intro.Text = 'Choose the login for this computer. Your records will be saved locally and work without internet.'
$intro.SetBounds(24, 18, 390, 48)
$form.Controls.Add($intro)
$fields = @()
$names = @('Username', 'Password (8-256 characters)', 'Confirm password')
for ($i = 0; $i -lt 3; $i++) {
  $label = New-Object Windows.Forms.Label
  $label.Text = $names[$i]; $label.SetBounds(24, (78 + $i * 65), 390, 22)
  $field = New-Object Windows.Forms.TextBox
  $field.SetBounds(24, (102 + $i * 65), 390, 28)
  $field.MaxLength = 256
  if ($i -gt 0) { $field.UseSystemPasswordChar = $true } else { $field.MaxLength = 100 }
  $form.Controls.Add($label); $form.Controls.Add($field); $fields += $field
}
$save = New-Object Windows.Forms.Button
$save.Text = 'Save and open'; $save.SetBounds(254, 285, 160, 35)
$form.Controls.Add($save); $form.AcceptButton = $save
$save.Add_Click({
  if (-not $fields[0].Text.Trim() -or $fields[1].Text.Length -lt 8 -or $fields[1].Text -cne $fields[2].Text) {
    [Windows.Forms.MessageBox]::Show($form, 'Enter a username and matching passwords of at least 8 characters.', 'Check login details', 'OK', 'Warning') | Out-Null
    return
  }
  try {
    Save-DesktopAccount $fields[0].Text $fields[1].Text
    $fields[1].Clear(); $fields[2].Clear(); $form.Close()
  } catch { [Windows.Forms.MessageBox]::Show($form, $_.Exception.Message, 'Setup problem', 'OK', 'Error') | Out-Null }
})
[void]$form.ShowDialog()
$form.Dispose()
