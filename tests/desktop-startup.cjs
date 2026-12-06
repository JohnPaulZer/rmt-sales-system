'use strict';
const { _electron: electron } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const runScript = require('../desktop/run-script.cjs');

(async () => {
  const root = path.resolve(process.env.RMT_TEST_APP_DIR || fs.readFileSync(path.join(__dirname, '../.local/last-desktop-build.txt'), 'utf8').trim());
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'rmt-startup-'));
  const powershell = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  let desktop, heldPort;
  try {
    // This child inherits stdout and outlives the launcher. execFile's callback
    // would wait for the child to close the pipe, even after PowerShell exits.
    const pidFile = path.join(temporary, 'child.pid');
    const script = path.join(temporary, 'background.ps1');
    fs.writeFileSync(script, `$info = New-Object Diagnostics.ProcessStartInfo
$info.FileName = '${powershell.replace(/'/g, "''")}'
$info.Arguments = '-NoProfile -NonInteractive -Command Start-Sleep -Seconds 15'
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
$child = [Diagnostics.Process]::Start($info)
[IO.File]::WriteAllText('${pidFile.replace(/'/g, "''")}', [string]$child.Id)
exit 0
`);
    const started = Date.now();
    await runScript(temporary, temporary, 'background.ps1', { timeout: 5000 });
    assert.ok(Date.now() - started < 10000, 'Launcher must finish while its background child is still running');
    const childPid = Number(fs.readFileSync(pidFile, 'utf8'));
    process.kill(childPid, 0);
    process.kill(childPid);
    fs.writeFileSync(path.join(temporary, 'timeout.ps1'), 'Start-Sleep -Seconds 15');
    await assert.rejects(runScript(temporary, temporary, 'timeout.ps1', { timeout: 300 }), /took too long/);
    fs.writeFileSync(path.join(temporary, 'failure.ps1'), 'exit 7');
    await assert.rejects(runScript(temporary, temporary, 'failure.ps1'), /exit 7/);
    console.log('PASS: launcher finishes with a live background child; timeout and failure are reported.');

    const launch = async (name, port) => {
      const data = path.join(temporary, name);
      fs.mkdirSync(data);
      const env = { ...process.env, RMT_DESKTOP_DATA_DIR: data, RMT_DESKTOP_PORT: String(port) };
      delete env.ELECTRON_RUN_AS_NODE;
      desktop = await electron.launch({ executablePath: path.join(root, 'RickysMeatShop.exe'), env, timeout: 30000 });
      const page = await desktop.firstWindow();
      assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true, 'A window must be visible before setup or database readiness');
      return { data, page };
    };
    const findSetup = async () => {
      const parentPid = await desktop.evaluate(() => process.pid);
      for (let attempt = 0; attempt < 40; attempt++) {
        const processes = JSON.parse(execFileSync(powershell, ['-NoProfile', '-Command', `ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${parentPid}' | Where-Object { $_.Name -eq 'powershell.exe' } | ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue } | Where-Object { $_.MainWindowTitle -eq "Ricky's Meat Shop - first-time setup" } | Select-Object Id,MainWindowHandle)`], { windowsHide: true, encoding: 'utf8' }));
        if (processes.length) return processes[0];
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      assert.fail('First-time setup must display a native window');
    };
    const setup = await launch('first-time', 3068);
    await setup.page.getByRole('heading', { name: 'Set up your shop account' }).waitFor();
    const setupPid = (await findSetup()).Id;
    assert.equal(fs.existsSync(path.join(setup.data, 'auth.json')), false);
    // Closing during first-time setup must terminate its helper and release the lock.
    let exited = once(desktop.process(), 'exit');
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await exited;
    desktop = null;
    assert.throws(() => process.kill(setupPid, 0), 'Closing startup must not leave setup running');
    console.log('PASS: fresh installation shows startup and account setup; closing cancels startup cleanly.');

    const fresh = await launch('new-account', 3068);
    const form = await findSetup();
    execFileSync(powershell, ['-NoProfile', '-Command', `
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class SetupControls {
  public delegate bool Callback(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, Callback callback, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string s);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect rect);
  public struct Rect { public int Left, Top, Right, Bottom; }
  public static int Top(IntPtr h) { Rect r; GetWindowRect(h, out r); return r.Top; }
  public static string Class(IntPtr h) { var s=new StringBuilder(256); GetClassName(h,s,256); return s.ToString(); }
  public static string Text(IntPtr h) { var s=new StringBuilder(256); GetWindowText(h,s,256); return s.ToString(); }
  public static IntPtr[] Children(IntPtr h) { var list=new List<IntPtr>(); EnumChildWindows(h,(c,l)=>{list.Add(c);return true;},IntPtr.Zero); return list.ToArray(); }
}
'@
$controls = [SetupControls]::Children([IntPtr]${form.MainWindowHandle})
$edits = @($controls | Where-Object { [SetupControls]::Class($_) -like 'WindowsForms10.EDIT.*' } | Sort-Object { [SetupControls]::Top($_) })
if ($edits.Count -ne 3) { throw "Expected three account fields, found $($edits.Count)" }
$values = @('startup-owner', 'startup-test-password', 'startup-test-password')
for ($i = 0; $i -lt 3; $i++) { [void][SetupControls]::SendMessage($edits[$i], 12, [IntPtr]::Zero, $values[$i]) }
$save = $controls | Where-Object { [SetupControls]::Text($_) -eq 'Save and open' }
if (-not $save) { throw 'Save button missing' }
[void][SetupControls]::PostMessage($save, 245, [IntPtr]::Zero, [IntPtr]::Zero)
`], { windowsHide: true, timeout: 15000 });
    await fresh.page.waitForURL('http://127.0.0.1:3068/');
    await fresh.page.locator('#loginSubmit').waitFor({ state: 'visible' });
    assert.equal(fs.existsSync(path.join(fresh.data, 'auth.json')), true);
    exited = once(desktop.process(), 'exit');
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await exited;
    desktop = null;
    console.log('PASS: saving first-time credentials opens the login screen with the bundled database.');

    heldPort = net.createServer(socket => socket.end('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{"app":"other-app"}'));
    heldPort.listen(3069, '127.0.0.1');
    await once(heldPort, 'listening');
    const conflict = await launch('port-conflict', 3069);
    // Keep the error window visible without blocking this test on a native dialog.
    await desktop.evaluate(({ dialog }) => { dialog.showMessageBox = () => new Promise(() => {}); });
    await conflict.page.getByRole('heading', { name: 'Unable to open your shop' }).waitFor();
    assert.match(await conflict.page.locator('body').innerText(), /port is already in use/);
    assert.match(fs.readFileSync(path.join(conflict.data, 'desktop.log'), 'utf8'), /Startup failed/);
    exited = once(desktop.process(), 'exit');
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await exited;
    desktop = null;
    console.log('PASS: port conflicts produce a visible error and a diagnostic log, and the window can close.');
  } finally {
    if (desktop) await desktop.close().catch(() => {});
    if (heldPort) await new Promise(resolve => heldPort.close(resolve));
    const tempRoot = path.resolve(os.tmpdir()) + path.sep;
    assert.ok(temporary.startsWith(tempRoot) && path.basename(temporary).startsWith('rmt-startup-'));
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
