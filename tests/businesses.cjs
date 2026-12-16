'use strict';
const { chromium } = require('@playwright/test');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { saveCredentials } = require('../auth');
const XLSX = require('../js/vendor/xlsx.full.min.js');

(async () => {
  const root = path.resolve(process.env.RMT_TEST_APP_DIR || path.join(__dirname, '..'));
  const runtime = fs.existsSync(path.join(root, 'runtime/node.exe')) ? path.join(root, 'runtime/node.exe')
    : path.join(__dirname, '../.local/build-tools/v24.23.0/node-v24.23.0-win-x64/node.exe');
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rmt-businesses-'));
  const base = 'http://127.0.0.1:3072';
  saveCredentials('business-owner', 'business-test-password', path.join(data, 'auth.json'));
  let server, browser;
  const start = async () => {
    server = spawn(runtime, [path.join(root, 'server.js')], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      env: { ...process.env, PORT: '3072', RMT_STORAGE: 'sqlite', RMT_DATA_DIR: data, RMT_AUTH_FILE: path.join(data, 'auth.json') } });
    let errors = ''; server.stderr.on('data', chunk => { errors += chunk; });
    await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw new Error(errors); })]);
  };
  const stop = async () => { if (server && server.exitCode === null) { const ended = once(server, 'exit'); server.send('shutdown'); await ended; } };
  try {
    await start();
    for (const suffix of ['', '?business=trading']) assert.equal((await fetch(base + '/api/state' + suffix)).status, 401);
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, extraHTTPHeaders: { Origin: base } });
    await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await require('./dialog-helpers.cjs')(page);
    const login = () => context.request.post(base + '/api/auth/login', { data: { username: 'business-owner', password: 'business-test-password' } });
    assert.equal((await login()).status(), 200);
    const get = async (id = 'meatshop') => (await context.request.get(`${base}/api/state?business=${id}`)).json();
    const put = (id, payload) => context.request.put(`${base}/api/state?business=${id}`, { data: payload });
    // Seed via the old endpoint exactly as a version 1.x installation would.
    const originalWorkbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(originalWorkbook, XLSX.utils.aoa_to_sheet([['Original shop file'], ['Kept with the original shop']]), 'Original');
    const legacy = { inventory: [{ id: 'legacy-kasim', name: 'KASIM', category: 'Pork', stock: 2, kgs: 20, price: 250, basis: 'kgs', lowThreshold: 3 }], logs: [],
      workbookArchives: [{ id: 'original-file', name: 'original-stock.xlsx', data: XLSX.write(originalWorkbook, { type: 'base64', bookType: 'xlsx' }) }] };
    assert.equal((await context.request.put(base + '/api/state', { data: { revision: 0, state: legacy } })).status(), 200);
    assert.deepEqual((await get()).state, legacy);
    assert.deepEqual((await get('trading')).state, { inventory: [], logs: [], workbookArchives: [] });
    for (const id of ['invalid', '__proto__', 'trading&business=meatshop']) assert.equal((await context.request.get(`${base}/api/state?business=${id}`)).status(), 400);
    assert.equal((await put('trading', { revision: 0, state: legacy, businessId: 'meatshop' })).status(), 400);
    const ready = () => page.waitForFunction(() => !document.getElementById('salesSystem').hidden && !document.getElementById('salesSystem').inert);
    await page.goto(base); await ready();
    assert.equal(await page.locator('#businessSelector').inputValue(), 'meatshop');
    assert.equal(await page.evaluate(() => inventory[0].kgs), 20);
    const switchBusiness = async id => {
      await page.locator('#businessSelector').selectOption(id);
      await page.locator('#confirmOkBtn').click();
      await page.waitForURL(`**/?business=${id}`); await ready();
      assert.equal(await page.locator('#businessSelector').inputValue(), id);
    };
    // Cancelling a switch preserves the current form and business.
    await page.locator('#inputName').selectOption('KASIM');
    await page.locator('#inputKgs').fill('7');
    await page.locator('#businessSelector').selectOption('trading');
    await page.locator('#confirmCancelBtn').click();
    assert.equal(await page.locator('#inputKgs').inputValue(), '7');
    await page.locator('#btnResetForm').click();
    const addToCart = async () => {
      await page.locator('[data-tab="sales"]').click();
      await page.locator('[data-action="open-sale-kg"]').first().click();
      await page.locator('#saleKgInput').fill('2'); await page.locator('#saleKgSubmitBtn').click();
    };
    await addToCart();
    await page.locator('#businessSelector').selectOption('trading');
    await page.waitForFunction(() => document.getElementById('confirmModal').open);
    assert.match(await page.evaluate(() => document.getElementById('confirmMessage').textContent), /Finish or clear/);
    await page.evaluate(() => document.getElementById('confirmOkBtn').click());
    assert.equal(await page.evaluate(() => cart.length), 1);
    await page.locator('#btnCompleteSale').click();
    await page.locator('#receiptModal').waitFor();
    assert.match(await page.locator('#receiptContent').textContent(), /Ricky's Meatshop/);
    await page.evaluate(() => LocalDatabase.flush());
    await page.locator('[data-action="close-receipt"]').first().click();
    const original = (await get()).state;
    assert.equal(original.inventory[0].kgs, 18);
    assert.equal(original.logs.filter(log => log.type === 'sale').length, 1);
    const downloadBackup = async (prefix, file) => {
      const downloaded = page.waitForEvent('download'); await page.locator('#btnExportExcel').click();
      const download = await downloaded;
      assert.ok(download.suggestedFilename().startsWith(prefix));
      await download.saveAs(file);
      return XLSX.read(fs.readFileSync(file), { type: 'buffer' });
    };
    const meatBackup = path.join(data, 'meatshop.xlsx');
    await downloadBackup('RICKYS_MEATSHOP_', meatBackup);
    await switchBusiness('trading');
    assert.deepEqual(await page.evaluate(() => [inventory, logs, workbookArchives]), [[], [], []]);
    assert.equal(await page.locator('#inputKgs').inputValue(), '');
    await page.locator('#inputName').selectOption('KASIM');
    await page.locator('#inputKgs').fill('50'); await page.locator('#inputPrice').fill('300');
    await page.locator('#btnSaveItem').click();
    await addToCart(); await page.locator('#btnCompleteSale').click();
    await page.locator('#receiptModal').waitFor();
    assert.match(await page.locator('#receiptContent').textContent(), /Ricky Meatshop Trading/);
    await page.evaluate(() => LocalDatabase.flush());
    await page.locator('[data-action="close-receipt"]').first().click();
    assert.deepEqual((await get()).state, original, 'Trading sales never change the original shop');
    assert.equal((await get('trading')).state.inventory[0].kgs, 48);
    assert.equal((await get('trading')).state.logs.find(log => log.type === 'sale').amount, 600);
    const backupFile = path.join(data, 'trading.xlsx');
    const workbook = await downloadBackup('RICKY_MEATSHOP_TRADING_', backupFile);
    const stored = JSON.parse(XLSX.utils.sheet_to_json(workbook.Sheets['_RMT App State'], { header: 1 }).slice(1).map(row => row[0]).join(''));
    assert.equal(stored.business.id, 'trading'); assert.equal(stored.inventory[0].kgs, 48);
    assert.equal(stored.logs.find(log => log.type === 'sale').amount, 600);
    assert.ok(!stored.inventory.some(item => item.id === 'legacy-kasim'));
    await page.locator('[data-tab="import"]').click();
    await page.locator('#excelFileInput').setInputFiles(meatBackup);
    await page.locator('#importFileName').filter({ hasText: 'meatshop.xlsx' }).waitFor();
    await page.locator('#importMode').selectOption('replace'); await page.locator('#btnImportAllSheets').click();
    await page.waitForFunction(() => document.getElementById('confirmModal').open);
    assert.match(await page.evaluate(() => document.getElementById('confirmMessage').textContent), /different business/);
    await page.evaluate(() => document.getElementById('confirmOkBtn').click());
    assert.equal((await get('trading')).state.inventory[0].kgs, 48);
    // Restore a Trading backup into Trading only, with separate revision checks.
    let trading = await get('trading');
    assert.equal((await put('trading', { ...trading, state: { inventory: [], logs: [], workbookArchives: [] } })).status(), 200);
    assert.equal((await put('trading', trading)).status(), 409);
    await page.reload(); await ready();
    await page.locator('[data-tab="import"]').click();
    await page.locator('#excelFileInput').setInputFiles(backupFile);
    await page.locator('#importFileName').filter({ hasText: 'trading.xlsx' }).waitFor();
    await page.locator('#importMode').selectOption('replace'); await page.locator('#btnImportAllSheets').click();
    await page.locator('#confirmOkBtn').click();
    await page.waitForFunction(() => inventory[0]?.kgs === 48); await page.evaluate(() => LocalDatabase.flush());
    assert.deepEqual((await get()).state, original);
    // A failed save must block switching and leave all records visible.
    await page.evaluate(() => { window.realFlush = LocalDatabase.flush; LocalDatabase.flush = async () => { throw new Error('Test unsaved changes'); }; });
    await page.locator('#businessSelector').selectOption('meatshop'); await page.locator('#confirmOkBtn').click();
    await page.waitForFunction(() => document.getElementById('confirmModal').open);
    assert.match(await page.evaluate(() => document.getElementById('confirmMessage').textContent), /Test unsaved changes/);
    await page.evaluate(() => document.getElementById('confirmOkBtn').click());
    assert.equal(await page.locator('#businessSelector').inputValue(), 'trading');
    await page.evaluate(() => { LocalDatabase.flush = window.realFlush; });
    fs.mkdirSync('.local/previews', { recursive: true });
    await page.screenshot({ path: '.local/previews/trading-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: '.local/previews/trading-mobile.png', fullPage: true });
    await stop(); await start(); await login();
    await page.reload(); await ready();
    assert.equal(await page.locator('#businessSelector').inputValue(), 'trading');
    assert.equal(await page.evaluate(() => inventory[0].kgs), 48);
    await switchBusiness('meatshop');
    assert.equal(await page.evaluate(() => inventory[0].kgs), 18);
    assert.deepEqual((await get()).state, original);
    // A stale/misconfigured server must not expose the original shop under Trading.
    await page.route('**/api/business-state?business=trading', route => route.fulfill({ json: { state: original, revision: 1 } }));
    await page.goto(base + '/?business=trading');
    await page.waitForFunction(() => document.getElementById('loginError').textContent.includes('verify the selected business'));
    assert.equal(await page.locator('#salesSystem').isVisible(), false);
    assert.equal(await page.evaluate(() => inventory.length), 0);
    assert.deepEqual(errors, []);
    console.log('PASS: existing records preserved; separate inventory, sales, logs, revisions and backups; restore isolation; switch cancellation/cart/save guards; restart persistence; mobile layout; no internet required.');
  } finally {
    if (browser) await browser.close(); await stop();
    assert.ok(data.startsWith(path.join(os.tmpdir(), 'rmt-businesses-')));
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
