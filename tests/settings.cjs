const { chromium } = require('@playwright/test');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { MongoClient } = require('mongodb');
const { saveCredentials } = require('../auth');

(async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rmt-settings-'));
  const authFile = path.join(directory, 'auth.json');
  saveCredentials('settings-owner', 'old-test-password', authFile);
  const db = 'rmt_settings_test_' + Date.now(), base = 'http://localhost:3039';
  const client = new MongoClient('mongodb://127.0.0.1:27017');
  let server, browser;
  async function start() {
    server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: '3039', MONGODB_DB: db, RMT_AUTH_FILE: authFile }, stdio: 'pipe', windowsHide: true });
    await new Promise((resolve, reject) => {
      server.stdout.once('data', resolve); server.once('error', reject);
      server.once('exit', code => reject(new Error(`Server exited: ${code}`)));
    });
  }
  async function stop() { if (server && server.exitCode === null) { const ended = once(server, 'exit'); server.kill(); await ended; } }
  const post = (url, body, cookie) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  try {
    await client.connect();
    const state = { inventory: [], logs: [], workbookArchives: [] };
    await client.db(db).collection('app_state').insertOne({ _id: 'main', state, revision: 1 });
    await start();
    assert.equal((await fetch(base + '/api/settings')).status, 401);
    assert.equal((await post('/api/auth/account', {})).status, 401);
    const secondLogin = await post('/api/auth/login', { username: 'settings-owner', password: 'old-test-password' });
    const otherCookie = secondLogin.headers.get('set-cookie').split(';')[0];

    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    await require('./dialog-helpers.cjs')(page);
    const errors = []; page.on('pageerror', err => errors.push(err.message));
    await page.goto(base);
    await page.locator('#loginUsername').fill('settings-owner'); await page.locator('#loginPassword').fill('old-test-password');
    await page.locator('#loginSubmit').click(); await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    await page.locator('[data-tab="settings"]').click();
    assert.equal(await page.locator('#settingsUsername').inputValue(), 'settings-owner');
    assert.equal(await page.locator('#databaseStatus').isVisible(), true);
    assert.equal(await page.locator('#inventorySummary').isVisible(), false);
    const originalAccount = fs.readFileSync(authFile, 'utf8');
    await page.locator('#settingsCurrentPassword').fill('wrong-password');
    await page.locator('#saveAccountSettings').click();
    await page.locator('#accountSettingsMessage').filter({ hasText: 'current password is incorrect' }).waitFor();
    assert.equal(fs.readFileSync(authFile, 'utf8'), originalAccount);
    await page.locator('#settingsCurrentPassword').fill('old-test-password');
    await page.locator('#settingsNewPassword').fill('new-test-password'); await page.locator('#settingsConfirmPassword').fill('mismatch');
    await page.locator('#saveAccountSettings').click();
    await page.locator('#accountSettingsMessage').filter({ hasText: 'do not match' }).waitFor();
    assert.equal(fs.readFileSync(authFile, 'utf8'), originalAccount);
    const invalid = await page.request.post(base + '/api/auth/account', { headers: { Origin: base }, data: { username: 'new-owner', currentPassword: 'old-test-password', newPassword: 'short', confirmPassword: 'short' } });
    assert.equal(invalid.status(), 400);
    const crossOrigin = await page.request.post(base + '/api/auth/account', { headers: { Origin: 'http://elsewhere.example' }, data: {} });
    assert.equal(crossOrigin.status(), 403);

    await page.locator('#settingsLowStock').fill('17.5'); await page.locator('#inventorySettingsForm button[type="submit"]').click();
    await page.locator('#inventorySettingsMessage').filter({ hasText: 'Preferences saved' }).waitFor();
    assert.equal((await (await page.request.get(base + '/api/settings')).json()).settings.lowStockThreshold, 17.5);
    assert.equal((await page.request.put(base + '/api/settings', { headers: { Origin: base }, data: { settings: { lowStockThreshold: 2 }, revision: 0 } })).status(), 409);
    assert.equal((await page.request.put(base + '/api/settings', { headers: { Origin: base }, data: { settings: { lowStockThreshold: -1 }, revision: 1 } })).status(), 400);
    assert.deepEqual((await client.db(db).collection('app_state').findOne({ _id: 'main' })).state, state);
    await page.locator('[data-tab="inventory"]').click();
    await page.locator('#inputName').selectOption('KASIM'); assert.equal(await page.locator('#inputLowThreshold').inputValue(), '17.5');
    await page.locator('#btnResetForm').click(); assert.equal(await page.locator('#inputLowThreshold').inputValue(), '17.5');
    await page.reload(); await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.equal(await page.locator('#inputLowThreshold').inputValue(), '17.5');
    await page.locator('[data-tab="settings"]').click();
    await page.locator('#settingsLowStock').fill('0'); await page.locator('#inventorySettingsForm button[type="submit"]').click();
    await page.locator('#inventorySettingsMessage').filter({ hasText: 'Preferences saved' }).waitFor();
    assert.equal((await (await page.request.get(base + '/api/settings')).json()).settings.lowStockThreshold, 0);
    await page.locator('#settingsCheckConnection').click(); await page.locator('#settingsConnectionMessage').filter({ hasText: 'Database connected.' }).waitFor();
    const download = page.waitForEvent('download'); await page.locator('#settingsExportBackup').click();
    assert.ok((await download).suggestedFilename().endsWith('.xlsx'));
    await page.locator('#settingsImportBackup').click(); assert.equal(await page.locator('#tab-import').isVisible(), true);
    await page.locator('[data-tab="settings"]').click();

    // Username-only changes keep the current password and revoke other sessions.
    await page.locator('#settingsUsername').fill('renamed-owner'); await page.locator('#settingsCurrentPassword').fill('old-test-password');
    await page.locator('#saveAccountSettings').click(); await page.locator('#accountSettingsMessage').filter({ hasText: 'Login details updated' }).waitFor();
    assert.equal((await fetch(base + '/api/state', { headers: { Cookie: otherCookie } })).status, 401);
    assert.equal((await page.request.get(base + '/api/state')).status(), 200);
    assert.equal((await post('/api/auth/login', { username: 'settings-owner', password: 'old-test-password' })).status, 401);
    assert.equal((await post('/api/auth/login', { username: 'renamed-owner', password: 'old-test-password' })).status, 200);
    await page.locator('#settingsCurrentPassword').fill('old-test-password');
    await page.locator('#settingsNewPassword').fill('new-test-password'); await page.locator('#settingsConfirmPassword').fill('new-test-password');
    await page.locator('#saveAccountSettings').click();
    await page.waitForFunction(() => document.getElementById('settingsNewPassword').value === '' && document.getElementById('accountSettingsMessage').textContent.includes('updated'));
    const account = fs.readFileSync(authFile, 'utf8');
    assert.ok(!account.includes('new-test-password')); assert.ok(!account.includes('old-test-password'));
    fs.mkdirSync('.local/previews', { recursive: true });
    await page.screenshot({ path: '.local/previews/settings-desktop.png', fullPage: true });
    await page.locator('#tab-settings [data-theme-toggle]').click();
    await page.waitForFunction(() => !document.querySelector('[data-theme-toggle][aria-disabled="true"]'));
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: '.local/previews/settings-mobile.png', fullPage: true });
    await stop(); await start();
    assert.equal((await post('/api/auth/login', { username: 'renamed-owner', password: 'old-test-password' })).status, 401);
    const newLogin = await post('/api/auth/login', { username: 'renamed-owner', password: 'new-test-password' });
    assert.equal(newLogin.status, 200);
    const cookie = newLogin.headers.get('set-cookie').split(';')[0];
    const saved = await (await fetch(base + '/api/settings', { headers: { Cookie: cookie } })).json();
    assert.equal(saved.settings.lowStockThreshold, 0);
    assert.deepEqual((await client.db(db).collection('app_state').findOne({ _id: 'main' })).state, state);
    assert.deepEqual(errors, []);
    console.log('PASS: current-password verification, validation, username/password updates, session revocation, persistence after restart, preferences/conflicts, zero threshold, backup, connection status, theme, and mobile layout.');
  } finally {
    if (browser) await browser.close(); await stop();
    await client.db(db).dropDatabase(); await client.close();
    fs.unlinkSync(authFile); fs.rmdirSync(directory);
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
