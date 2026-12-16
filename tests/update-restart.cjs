'use strict';
// Exercise the actual install click, shutdown, Inno Setup and relaunch, with an
// isolated copy of the packaged app. Never register an installation or shortcut.
const { _electron: electron } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { saveCredentials } = require('../auth');
const local = path.resolve(__dirname, '../.local');
const stage = path.resolve(process.env.RMT_TEST_APP_DIR || fs.readFileSync(path.join(local, 'last-desktop-build.txt'), 'utf8').trim());
const sandbox = fs.mkdtempSync(path.join(local, 'restart test '));
const root = path.join(sandbox, 'Shop app');
const data = path.join(sandbox, 'Shop data');
const exe = path.join(root, 'RickysMeatShop.exe');
const port = '3077';
const env = { ...process.env, RMT_DESKTOP_DATA_DIR: data, RMT_DESKTOP_PORT: port };
delete env.ELECTRON_RUN_AS_NODE;
const base = 'http://127.0.0.1:' + port;
const version = '99.0.0';
function compile() {
  const source = fs.readFileSync(path.join(__dirname, '../scripts/desktop.iss'), 'utf8');
  const check = source.slice(source.indexOf('[Code]'));
  for (const [file, output] of [['package.json', 'server.json'], ['resources/app/package.json', 'shell.json']]) {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8').replace(/^\uFEFF/, ''));
    fs.writeFileSync(path.join(sandbox, output), JSON.stringify({ ...manifest, version }));
  }
  fs.writeFileSync(path.join(sandbox, 'test.iss'), `[Setup]
AppName=Temporary RMT test
AppVersion=${version}
DefaultDirName=${root}
PrivilegesRequired=lowest
Uninstallable=no
UsePreviousAppDir=no
DisableProgramGroupPage=yes
CloseApplications=no
RestartApplications=no
OutputDir=.
OutputBaseFilename=fixture
[Files]
Source: "server.json"; DestDir: "{app}"; DestName: "package.json"; Flags: ignoreversion
Source: "shell.json"; DestDir: "{app}\\resources\\app"; DestName: "package.json"; Flags: ignoreversion
${check}
function InitializeSetup(): Boolean;
begin
  Result := CompareText(ExpandConstant('{param:DIR|}'), '${root.replaceAll("'", "''")}') = 0;
end;
`);
  execFileSync(path.join(local, 'build-tools/inno/ISCC.exe'), ['/Q', path.join(sandbox, 'test.iss')], { windowsHide: true });
  return fs.readFileSync(path.join(sandbox, 'fixture.exe'));
}
async function until(predicate, description, ms = 30000) {
  const deadline = Date.now() + ms;
  do {
    if (await predicate()) return;
    await delay(250);
  } while (Date.now() < deadline);
  throw new Error('Timed out waiting for ' + description);
}
function health() {
  return fetch(base + '/api/health', { signal: AbortSignal.timeout(1000) }).then(r => r.json()).catch(() => null);
}
function closeRestartedApp() {
  const result = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
    $p = Get-Process -Name RickysMeatShop -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:RMT_FIXTURE_EXE -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if ($p -and $p.CloseMainWindow() -and $p.WaitForExit(15000)) { 'closed' }
  `], { windowsHide: true, encoding: 'utf8', env: { ...env, RMT_FIXTURE_EXE: exe } });
  return result.trim() === 'closed';
}
(async () => {
  let app, page, successful = false;
  try {
    assert.equal(await health(), null, 'Test port must be available');
    fs.cpSync(stage, root, { recursive: true });
    fs.mkdirSync(data);
    saveCredentials('fixture', 'test-password', path.join(data, 'auth.json'));
    const bytes = compile();
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    execFileSync(path.join(root, 'runtime/node.exe'), ['-e', "require('express'); require('mongodb')"], { cwd: root, windowsHide: true });
    app = await electron.launch({ executablePath: exe, env, timeout: 45000 });
    const child = app.process();
    page = await app.firstWindow();
    await app.evaluate(({ dialog, net }, fixture) => {
      const original = globalThis.fetch;
      net.isOnline = () => true;
      dialog.showMessageBox = async (_window, options) => ({ response: options.title === 'Install app update' ? 1 : 0 });
      const name = 'RickysMeatShop-Setup-' + fixture.version + '-x64.exe';
      const body = process.getBuiltinModule('fs').readFileSync(fixture.filename);
      globalThis.fetch = async (url, options) => {
        if (String(url).startsWith('https://api.github.com/')) return Response.json({
          tag_name: 'v' + fixture.version, assets: [name, name + '.sha256'].map(filename => ({
            name: filename, state: 'uploaded', size: body.length,
            digest: filename === name ? 'sha256:' + fixture.hash : undefined,
            browser_download_url: 'https://github.com/JohnPaulZer/rmt-sales-system/releases/download/v' + fixture.version + '/' + filename
          }))
        });
        if (String(url).startsWith('https://github.com/')) return new Response(url.endsWith('.sha256') ? fixture.hash + '  ' + name : body);
        return original(url, options);
      };
    }, { version, filename: path.join(sandbox, 'fixture.exe'), hash });
    await page.waitForURL(base + '/', { timeout: 50000 });
    await page.evaluate(() => localStorage.setItem('rmt_walkthrough_v1', 'skipped'));
    await page.locator('#loginUsername').fill('fixture');
    await page.locator('#loginPassword').fill('test-password');
    await page.locator('#loginSubmit').click();
    await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    await page.locator('[data-tab="settings"]').click();
    await page.locator('#settingsUpdateStatus').filter({ hasText: '99.0.0' }).waitFor();
    await page.locator('#settingsDownloadUpdate').click();
    // Reproduce the old failure mode. A successful process exit without a
    // ready signal must keep the shop running and the download retryable.
    const helper = path.join(root, 'desktop', 'install-update.ps1');
    const script = fs.readFileSync(helper);
    fs.writeFileSync(helper, 'exit 0');
    await page.locator('#settingsInstallUpdate').click();
    await page.locator('#settingsUpdateStatus').filter({ hasText: 'Your shop is still open' }).waitFor();
    await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.equal(child.exitCode, null);
    assert.ok(await health());
    fs.writeFileSync(helper, script);
    console.log('An unresponsive installer helper kept the shop open and allowed a retry.');
    await page.locator('#settingsInstallUpdate').click();
    await page.locator('#settingsUpdateStatus').filter({ hasText: 'Starting the Windows installer' }).waitFor();
    console.log('Clicked Restart and install and accepted confirmation.');
    await until(() => child.exitCode !== null, 'confirmed update to exit the app');
    assert.equal(child.exitCode, 0);
    app = null;
    console.log('App exited, waiting for updated version to reopen.');
    await until(async () => (await health())?.version === version, 'updated database and app', 60000);
    await until(() => fs.readFileSync(path.join(data, 'desktop.log'), 'utf8').split('App window ready').length === 3, 'reopened window');
    assert.ok(closeRestartedApp(), 'The new app must show a visible window');
    await until(async () => !(await health()), 'database shutdown');
    successful = true;
    console.log('PASS: Restart and install closed the app, ran Inno Setup and reopened the updated desktop.');
  } finally {
    if (!successful) {
      console.error('Test diagnostics:', sandbox);
      if (page && !page.isClosed()) console.error(await page.locator('#settingsUpdateStatus').textContent({ timeout: 1500 }).catch(() => 'Window closed'));
      for (const file of ['desktop.log', 'updates/install.log', 'updates/helper.log']) {
        const filename = path.join(data, file);
        if (fs.existsSync(filename)) console.error(fs.readFileSync(filename, 'utf8').slice(-1200));
      }
      if (app) await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close()).catch(() => {});
    } else {
      assert.equal(path.dirname(fs.realpathSync(sandbox)), fs.realpathSync(local));
      assert.ok(path.basename(sandbox).startsWith('restart test '));
      fs.rmSync(sandbox, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
