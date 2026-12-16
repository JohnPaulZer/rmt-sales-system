'use strict';
const { _electron: electron } = require('@playwright/test');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { saveCredentials } = require('../auth');

(async () => {
  const root = path.resolve(process.env.RMT_TEST_APP_DIR || fs.readFileSync(path.join(__dirname, '../.local/last-desktop-build.txt'), 'utf8').trim());
  const executablePath = path.join(root, 'RickysMeatShop.exe');
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rmt-desktop-'));
  const port = '3058', base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, RMT_DESKTOP_DATA_DIR: data, RMT_DESKTOP_PORT: port };
  delete env.ELECTRON_RUN_AS_NODE;
  saveCredentials('desktop-owner', 'desktop-test-password', path.join(data, 'auth.json'));
  let desktop, page;
  const errors = [];
  const start = async () => {
    console.log('Launching packaged desktop...');
    desktop = await electron.launch({ executablePath, args: [], env, timeout: 45000 });
    page = await desktop.firstWindow();
    console.log('Desktop window opened.');
    page.on('pageerror', error => errors.push(error.message));
    try { await page.waitForURL(base + '/'); }
    catch (error) {
      for (const filename of ['desktop.log', 'server-error.log']) {
        const file = path.join(data, filename);
        if (fs.existsSync(file)) console.error(fs.readFileSync(file, 'utf8').slice(-1500));
      }
      throw error;
    }
    await page.evaluate(() => localStorage.setItem('rmt_walkthrough_v1', 'skipped'));
    await require('./dialog-helpers.cjs')(page);
    await page.reload();
  };
  const login = async () => {
    await page.locator('#loginUsername').fill('desktop-owner');
    await page.locator('#loginPassword').fill('desktop-test-password');
    await page.locator('#loginSubmit').click();
    await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
  };
  const state = () => page.evaluate(() => fetch('/api/state').then(response => response.json()));
  const close = async () => {
    const exited = once(desktop.process(), 'exit');
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await exited;
    desktop = null;
    await assert.rejects(fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1000) }), 'Closing the app must stop its database server');
  };
  try {
    await start();
    assert.equal(await desktop.evaluate(({ app }) => app.isPackaged), true);
    assert.deepEqual(await page.evaluate(() => [typeof require, typeof process]), ['undefined', 'undefined']);
    assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences().sandbox), true);
    const second = spawn(executablePath, [], { env, windowsHide: true, stdio: 'ignore' });
    assert.equal((await once(second, 'exit'))[0], 0, 'A second launch reuses the existing window');
    assert.equal(desktop.windows().length, 1);
    const stopScript = path.join(root, 'desktop', 'stop.ps1');
    assert.throws(() => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', stopScript, '-CheckOnly'], { env, windowsHide: true }), 'The installer must detect a running desktop');
    assert.equal(await page.locator('#rememberUsername').isChecked(), false);
    await page.locator('#rememberUsername').check();
    await login();
    console.log('Login and single-instance checks passed.');
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => localStorage.setItem('rmt_theme', theme), theme);
      await page.reload();
      await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
      await page.locator('#btnLogout').click();
      await page.locator('#confirmCancelBtn').click();
      assert.equal(await page.locator('#salesSystem').isVisible(), true, 'Cancelling logout keeps the shop open');
      await page.locator('#btnLogout').click();
      await page.locator('#confirmOkBtn').click();
      await page.waitForFunction(() => {
        const screen = document.getElementById('loginScreen');
        return screen && !screen.hidden && !screen.inert && !document.getElementById('loginSubmit').disabled;
      }, null, { timeout: 5000 }).catch(async error => {
        await page.screenshot({ path: path.join(__dirname, '../.local/previews/desktop-logout-failure.png') });
        throw error;
      });
      assert.equal(await page.locator('#salesSystem').isVisible(), false);
      assert.equal(await page.locator('#shopLoading').count(), 0, 'Logout returns directly to login without replaying startup');
      assert.equal(await page.locator('#loginPassword').inputValue(), '');
      assert.equal(await page.locator('#loginUsername').inputValue(), 'desktop-owner');
      assert.equal(await page.locator('#rememberUsername').isChecked(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'loginUsername');
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
      assert.equal(await page.evaluate(() => fetch('/api/state').then(response => response.status)), 401, 'Logout invalidates the session');
      assert.equal(page.url(), base + '/', 'The one-time logout hint is removed');
      await page.screenshot({ path: path.join(__dirname, `../.local/previews/desktop-logout-${theme}.png`) });
      await login();
    }
    console.log('Dark/light logout, cancellation, session invalidation, and repeat login passed.');
    assert.deepEqual((await state()).state.inventory, []);
    await page.locator('#inputName').selectOption('KASIM');
    await page.locator('#inputKgs').fill('20'); await page.locator('#inputPrice').fill('250');
    await page.locator('#btnSaveItem').click();
    await page.locator('[data-tab="sales"]').click();
    await page.locator('[data-action="open-sale-kg"]').first().click();
    await page.locator('#saleKgInput').fill('2'); await page.locator('#saleKgSubmitBtn').click();
    // A close attempt with a live cart must offer to stay, without losing that cart.
    await desktop.evaluate(({ dialog }) => { global.originalDialog = dialog.showMessageBox; dialog.showMessageBox = async () => ({ response: 0 }); });
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => cart.length), 1);
    await desktop.evaluate(({ dialog }) => { dialog.showMessageBox = global.originalDialog; });
    await page.locator('#btnCompleteSale').click();
    await page.locator('#receiptModal').waitFor({ state: 'visible' });
    await page.evaluate(() => LocalDatabase.flush());
    assert.equal((await state()).state.inventory[0].kgs, 18);
    await page.reload(); await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    await page.locator('#dailySalesNav').click();
    assert.equal(await page.locator('#dailySalesCount').textContent(), '1');
    assert.equal(await page.locator('#dailySalesTotal').textContent(), '₱500.00');
    assert.equal(await page.locator('#dailySalesWeight').textContent(), '2 kg');
    const itemSummary = page.locator('#dailySalesItemList summary');
    assert.match(await itemSummary.innerText(), /KASIM[\s\S]*2 kg[\s\S]*₱500.00/);
    await itemSummary.click();
    assert.match(await page.locator('#dailySalesItemList li').innerText(), /₱250\.00\/kg[\s\S]*₱500\.00/);
    await page.locator('[data-tab="import"]').click();
    await page.locator('#excelFileInput').setInputFiles(path.join(__dirname, 'fixtures/rmt.xlsx'));
    await page.locator('#importFileName').filter({ hasText: 'rmt.xlsx' }).waitFor();
    await page.locator('#importMode').selectOption('replace');
    await page.locator('#btnImportAllSheets').click(); await page.locator('#confirmOkBtn').click();
    await page.waitForFunction(() => inventory.length === 20); await page.evaluate(() => LocalDatabase.flush());
    const backup = path.join(data, 'desktop-backup.xlsx');
    await desktop.evaluate(({ session }, file) => {
      global.downloadDone = false;
      session.defaultSession.once('will-download', (_event, item) => {
        item.setSavePath(file);
        item.once('done', (_event, state) => { global.downloadDone = state; });
      });
    }, backup);
    await page.locator('#btnExportExcel').click();
    for (let attempt = 0; attempt < 40 && !await desktop.evaluate(() => global.downloadDone); attempt++) await page.waitForTimeout(100);
    assert.equal(await desktop.evaluate(() => global.downloadDone), 'completed');
    assert.ok(fs.statSync(backup).size > 1000);
    // Renderer isolation also applies after attempts to open remote pages and popups.
    await page.evaluate(() => window.open('https://example.com'));
    await page.evaluate(() => { location.href = 'https://example.com'; });
    await page.waitForTimeout(200);
    assert.equal(page.url(), base + '/'); assert.equal(desktop.windows().length, 1);
    // Simulate a failed save: closing must leave the app open by default.
    await desktop.evaluate(({ dialog }) => { global.originalDialog = dialog.showMessageBox; dialog.showMessageBox = async () => ({ response: 0 }); });
    await page.evaluate(() => { window.originalFlush = LocalDatabase.flush; LocalDatabase.flush = async () => { throw new Error('Test unsaved changes'); }; });
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await page.waitForTimeout(300); assert.equal(desktop.windows().length, 1);
    await page.evaluate(() => { LocalDatabase.flush = window.originalFlush; });
    await desktop.evaluate(({ dialog }) => { dialog.showMessageBox = global.originalDialog; });
    // Queue a final stock write and immediately close; graceful shutdown must persist it.
    await page.evaluate(() => { inventory[0].kgs = 123; LocalDatabase.save({ inventory, logs, workbookArchives }); });
    await close();
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', stopScript, '-CheckOnly'], { env, windowsHide: true });
    await start();
    await page.locator('#loginSubmit').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#loginSubmit').isVisible(), true, 'Restart requires login');
    assert.equal(await page.locator('#loginUsername').inputValue(), 'desktop-owner', 'The remembered username survives a desktop restart');
    assert.equal(await page.locator('#loginPassword').inputValue(), '');
    await login();
    const restored = (await state()).state;
    assert.equal(restored.inventory.length, 20); assert.equal(restored.inventory[0].kgs, 123);
    // Business changes navigate within the secure desktop origin and retain the session.
    await page.locator('#businessSelector').selectOption('trading');
    await page.locator('#confirmOkBtn').click();
    await page.waitForURL(base + '/?business=trading');
    await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.deepEqual(await page.evaluate(() => [inventory, logs, workbookArchives]), [[], [], []]);
    assert.equal(await page.locator('#dailySalesNav').count(), 0);
    await page.locator('#businessSelector').selectOption('meatshop');
    await page.locator('#confirmOkBtn').click();
    await page.waitForURL(base + '/?business=meatshop');
    await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.equal(await page.evaluate(() => inventory[0].kgs), 123);
    assert.equal(await page.locator('#dailySalesNav').isVisible(), true);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: path.join(__dirname, '../.local/previews/desktop-app.png') });
    await close();
    console.log('PASS: packaged desktop, single instance, installer running check, renderer isolation, login/logout/relogin, stock/sale, cart close guard, Excel import/export, failed-save guard, pending-save shutdown, restart persistence, and server cleanup.');
  } finally {
    if (desktop && desktop.process().exitCode === null) {
      const exited = once(desktop.process(), 'exit');
      await desktop.evaluate(({ app }) => app.exit(1)).catch(() => {});
      await exited;
    }
    assert.ok(data.startsWith(path.join(os.tmpdir(), 'rmt-desktop-')));
    // Parent disconnect closes the database even when a failed test terminates the shell.
    for (let attempt = 0; attempt < 30; attempt++) {
      try { await fetch(base + '/api/health', { signal: AbortSignal.timeout(500) }); await new Promise(resolve => setTimeout(resolve, 100)); }
      catch { break; }
    }
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
