'use strict';
const { _electron: electron, chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { once } = require('node:events');
const { saveCredentials } = require('../auth');
(async () => {
  const root = path.resolve(process.env.RMT_TEST_APP_DIR || fs.readFileSync(path.join(__dirname, '../.local/last-desktop-build.txt'), 'utf8').trim());
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rmt-update-ui-'));
  const version = require('../package.json').version;
  const env = { ...process.env, RMT_DESKTOP_DATA_DIR: data, RMT_DESKTOP_PORT: '3067' };
  delete env.ELECTRON_RUN_AS_NODE;
  saveCredentials('update-owner', 'update-test-password', path.join(data, 'auth.json'));
  let desktop, browser;
  try {
    desktop = await electron.launch({ executablePath: path.join(root, 'RickysMeatShop.exe'), env, timeout: 45000 });
    const page = await desktop.firstWindow();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const bytes = Buffer.from('Test installer fixture. Never execute this file.');
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    await desktop.evaluate(({ net, dialog }, fixture) => {
      const originalFetch = globalThis.fetch;
      globalThis.updateFixture = { online: false, dialogAnswer: 0, ...fixture };
      net.isOnline = () => globalThis.updateFixture.online;
      dialog.showMessageBox = async () => ({ response: globalThis.updateFixture.dialogAnswer });
      globalThis.fetch = async (url, options) => {
        const value = String(url), f = globalThis.updateFixture;
        const name = 'RickysMeatShop-Setup-99.0.0-x64.exe';
        if (value.startsWith('https://api.github.com/')) return new Response(JSON.stringify({
          tag_name: 'v99.0.0', draft: false, prerelease: false, assets: [name, name + '.sha256'].map(filename => ({
            name: filename, state: 'uploaded', size: Buffer.from(f.bytes, 'base64').length,
            digest: filename === name ? `sha256:${f.hash}` : undefined,
            browser_download_url: `https://github.com/JohnPaulZer/rmt-sales-system/releases/download/v99.0.0/${filename}`
          }))
        }));
        if (value.startsWith('https://github.com/')) return new Response(value.endsWith('.sha256') ? `${f.hash}  ${name}` : Buffer.from(f.bytes, 'base64'));
        return originalFetch(url, options);
      };
    }, { bytes: bytes.toString('base64'), hash });
    await page.waitForURL('http://127.0.0.1:3067/');
    await page.evaluate(() => localStorage.setItem('rmt_walkthrough_v1', 'skipped'));
    await page.locator('#loginUsername').fill('update-owner');
    await page.locator('#loginPassword').fill('update-test-password');
    await page.locator('#loginSubmit').click();
    await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    await page.locator('[data-tab="settings"]').click();
    assert.equal(await page.locator('#settingsAppVersion').textContent(), `v${version}`);
    await page.locator('#settingsCheckUpdates').click();
    await page.locator('#settingsUpdateStatus').filter({ hasText: 'offline' }).waitFor();
    assert.equal(await page.locator('#settingsDownloadUpdate').isVisible(), false);
    await desktop.evaluate(() => { globalThis.updateFixture.online = true; });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.locator('#appUpdateNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#appUpdateNoticeText').textContent(), /99.0.0/);
    await page.locator('#appUpdateDismiss').click();
    assert.equal(await page.locator('#appUpdateNotice').isVisible(), false);
    await page.locator('#settingsDownloadUpdate').click();
    await page.locator('#settingsInstallUpdate').waitFor({ state: 'visible' });
    assert.match(await page.locator('#settingsUpdateStatus').textContent(), /ready/);
    await page.locator('#settingsInstallUpdate').click(); // Native confirmation: keep working.
    await page.waitForFunction(() => !document.getElementById('settingsInstallUpdate').disabled);
    assert.equal(desktop.windows().length, 1);

    await desktop.evaluate(() => { globalThis.updateFixture.dialogAnswer = 1; });
    await page.evaluate(() => { cart = [{ id: 'test-cart' }]; });
    await page.locator('#settingsInstallUpdate').click();
    await page.locator('#settingsUpdateStatus').filter({ hasText: 'Finish or clear' }).waitFor();
    assert.equal(desktop.windows().length, 1);
    await page.evaluate(() => {
      cart = [];
      window.realFlush = LocalDatabase.flush;
      LocalDatabase.flush = async () => { throw new Error('Test: changes have not saved'); };
    });
    await page.locator('#settingsInstallUpdate').click();
    await page.locator('#settingsUpdateStatus').filter({ hasText: 'changes have not saved' }).waitFor();
    assert.equal(await page.locator('#salesSystem').getAttribute('inert'), null);
    await page.evaluate(() => { LocalDatabase.flush = window.realFlush; });
    await desktop.evaluate(() => { globalThis.updateFixture.online = false; });
    await page.locator('#settingsInstallUpdate').click();
    await page.locator('#settingsUpdateStatus').filter({ hasText: 'offline' }).waitFor();
    assert.equal(desktop.windows().length, 1);
    assert.equal(fs.readdirSync(path.join(data, 'updates')).some(name => name === 'install.log'), false);
    await desktop.evaluate(() => { globalThis.updateFixture.online = true; });
    // Renderer connectivity also disables both update actions immediately.
    await page.context().setOffline(true);
    await page.waitForFunction(() => document.getElementById('settingsInstallUpdate').disabled);
    await page.context().setOffline(false);
    await page.waitForFunction(() => !document.getElementById('settingsInstallUpdate').disabled);
    await page.locator('#settingsUpdateStatus').filter({ hasText: 'ready' }).waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    fs.mkdirSync('.local/previews', { recursive: true });
    await page.screenshot({ path: '.local/previews/updates-light.png', fullPage: true });
    await page.locator('#tab-settings [data-theme-toggle]').click();
    await page.waitForFunction(() => !document.querySelector('[data-theme-toggle][aria-disabled="true"]'));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: '.local/previews/updates-dark.png', fullPage: true, animations: 'disabled' });
    assert.deepEqual(await page.evaluate(() => [typeof require, typeof process]), ['undefined', 'undefined']);
    assert.deepEqual(errors, []);

    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const tab = await browser.newPage({ viewport: { width: 390, height: 844 } });
    assert.equal((await tab.request.get('http://127.0.0.1:3067/api/app-info')).status(), 401);
    await tab.goto('http://127.0.0.1:3067/');
    await tab.evaluate(() => localStorage.setItem('rmt_walkthrough_v1', 'skipped'));
    await tab.locator('#loginUsername').fill('update-owner');
    await tab.locator('#loginPassword').fill('update-test-password');
    await tab.locator('#loginSubmit').click();
    await tab.waitForFunction(() => !document.getElementById('salesSystem').inert);
    await tab.locator('[data-tab="settings"]').click();
    assert.equal(await tab.locator('#settingsAppVersion').textContent(), `v${version}`);
    assert.match(await tab.locator('#settingsUpdateStatus').textContent(), /installed Windows desktop app/);
    assert.equal(await tab.locator('#settingsCheckUpdates').isDisabled(), true);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await tab.screenshot({ path: '.local/previews/updates-mobile-browser.png', fullPage: true });
    await browser.close(); browser = null;
    const exited = once(desktop.process(), 'exit');
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await exited; desktop = null;
    console.log('PASS: packaged version, offline/reconnect, notification, verified download, install confirmation, cart/save guards, renderer isolation and mobile browser fallback.');
  } finally {
    if (browser) await browser.close();
    if (desktop) {
      const exited = once(desktop.process(), 'exit');
      await desktop.evaluate(({ app }) => app.exit(1)).catch(() => {});
      await exited;
    }
    // Allocated by this test; contains only fixture credentials and an empty shop database.
    assert.ok(data.startsWith(path.join(os.tmpdir(), 'rmt-update-ui-')));
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
