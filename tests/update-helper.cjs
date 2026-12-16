'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
(async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rmt-update-helper-'));
  const powershell = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  let parent, helper;
  try {
    const installDir = path.join(directory, 'program with spaces');
    fs.mkdirSync(installDir);
    const installer = path.join(directory, 'fixture.exe');
    const compile = path.join(directory, 'compile.ps1');
    fs.writeFileSync(compile, `param([string]$Output)
Add-Type -OutputAssembly $Output -OutputType WindowsApplication -TypeDefinition @'
using System;
using System.IO;
using System.Reflection;
public static class UpdateFixture {
  public static void Main(string[] args) {
    string file = Assembly.GetExecutingAssembly().Location;
    if (Path.GetFileName(file) == "RickysMeatShop.exe") {
      File.WriteAllText(Path.Combine(Path.GetDirectoryName(file), "restarted.txt"), "reopened");
    } else {
      string dir = Array.Find(args, value => value.StartsWith("/DIR="));
      if (dir == null) Environment.Exit(7);
      File.WriteAllText(Path.Combine(dir.Substring(5), "installed.txt"), String.Join("\\n", args));
    }
  }
}
'@
`);
    execFileSync(powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', compile, '-Output', installer], { windowsHide: true });
    fs.copyFileSync(installer, path.join(installDir, 'RickysMeatShop.exe'));
    parent = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { windowsHide: true, stdio: 'ignore' });
    await once(parent, 'spawn');
    const requestFile = path.join(directory, 'request.json');
    fs.writeFileSync(requestFile, JSON.stringify({ pid: parent.pid, installer, installDir,
      sha256: crypto.createHash('sha256').update(fs.readFileSync(installer)).digest('hex'), log: path.join(directory, 'install.log') }));
    helper = spawn(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
      path.resolve(__dirname, '../desktop/install-update.ps1'), '-RequestFile', requestFile], { windowsHide: true, stdio: 'pipe' });
    let output = ''; helper.stderr.on('data', chunk => { output += chunk; });
    const complete = once(helper, 'exit');
    for (let i = 0; i < 150 && !fs.existsSync(requestFile + '.ready') && helper.exitCode === null; i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(fs.existsSync(requestFile + '.ready'), 'The helper must be ready before we close the app. ' + output);
    assert.equal(fs.existsSync(path.join(installDir, 'installed.txt')), false, 'Installation waits for the app to exit');
    fs.renameSync(requestFile + '.ready', requestFile + '.install');
    parent.kill(); await once(parent, 'exit'); parent = null;
    const timeout = setTimeout(() => helper.kill(), 15000);
    const [code] = await complete; clearTimeout(timeout);
    assert.equal(code, 0, output);
    for (let i = 0; i < 40 && !fs.existsSync(path.join(installDir, 'restarted.txt')); i++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(fs.readFileSync(path.join(installDir, 'restarted.txt'), 'utf8'), 'reopened');
    const args = fs.readFileSync(path.join(installDir, 'installed.txt'), 'utf8');
    assert.ok(args.includes('/SILENT'));
    assert.ok(args.includes('/NORESTART'));
    assert.ok(args.includes('/DIR=' + installDir), 'Install paths with spaces remain one argument');
    assert.equal(fs.existsSync(installer), false);
    assert.equal(fs.existsSync(requestFile), false);
    assert.equal(fs.existsSync(requestFile + '.install'), false);
    console.log('PASS: update helper waits for app exit, verifies the installer, passes a path containing spaces, and reopens the app. Test executables only; no installation registry changes.');
  } finally {
    if (parent && parent.exitCode === null) parent.kill();
    if (helper && helper.exitCode === null) helper.kill();
    assert.ok(directory.startsWith(path.join(os.tmpdir(), 'rmt-update-helper-')));
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
