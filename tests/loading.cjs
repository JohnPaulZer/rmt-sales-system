'use strict';
const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const express = require('express');
const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const root = path.resolve(__dirname, '..');
  // Serve only frontend assets. Every API below is a fixture; no shop records are accessed.
  const app = express();
  app.get('/', (req, res) => res.sendFile(path.join(root, 'sales.html')));
  for (const dir of ['assets', 'css', 'js']) app.use('/' + dir, express.static(path.join(root, dir)));
  const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const errors = [], external = [], failedAssets = [];
  const screenshots = path.join(root, '.local/previews');
  fs.mkdirSync(screenshots, { recursive: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === base) return route.continue();
      external.push(route.request().url()); return route.abort();
    });
    context.on('page', page => {
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => { if (!response.ok() && !response.url().includes('/api/')) failedAssets.push(response.url()); });
    });
    const page = await context.newPage();
    assert.equal((await page.goto(base + '/assets/loading/')).status(), 200);
    await page.waitForFunction(() => +document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') >= 75);
    await page.getByRole('button', { name: 'Pause loading preview' }).click();
    const pausedAt = await page.getByRole('progressbar').getAttribute('aria-valuenow');
    await page.waitForTimeout(250);
    assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuenow'), pausedAt, 'Pause must freeze progress');
    await page.screenshot({ path: path.join(screenshots, 'loading-desktop.png') });
    for (const [width, height, name] of [[768, 1024, 'tablet'], [390, 844, 'mobile'], [320, 568, 'small'], [844, 390, 'landscape']]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no horizontal overflow`);
      const board = await page.getByRole('progressbar').boundingBox();
      assert.ok(board.x >= 0 && board.x + board.width + 25 <= width, `${name}: cutting board and handle fit`);
      if (name !== 'landscape') {
        const footer = await page.locator('.shop-loading__footer').boundingBox();
        assert.ok(footer.y + footer.height <= height + 1, `${name}: footer remains visible`);
      }
      await page.screenshot({ path: path.join(screenshots, `loading-${name}.png`) });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Resume loading preview' }).click();
    await page.waitForFunction(() => document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') === '100');
    assert.equal(await page.getByRole('button', { name: 'Pause loading preview' }).isDisabled(), true);
    await page.getByRole('button', { name: 'Replay' }).click();
    assert.ok(Number(await page.getByRole('progressbar').getAttribute('aria-valuenow')) < 10, 'Replay restarts the experience');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('.shop-board__knife').evaluate(el => getComputedStyle(el).animationName), 'none');
    await page.close();

    let authenticated = false, failing = false, holdState = false, releaseState;
    const stateGate = new Promise(resolve => { releaseState = resolve; });
    await context.route('**/api/auth/session', route => failing ? route.abort() : route.fulfill({ json: { authenticated, username: 'loading-test' } }));
    await context.route('**/api/auth/login', route => { authenticated = true; return route.fulfill({ json: { authenticated: true } }); });
    await context.route('**/api/auth/logout', route => { authenticated = false; return route.fulfill({ json: { ok: true } }); });
    await context.route('**/api/settings', route => route.fulfill({ json: { settings: { lowStockThreshold: 10 }, revision: 0 } }));
    await context.route('**/api/state', async route => {
      if (holdState) await stateGate;
      return route.fulfill({ json: { state: { inventory: [], logs: [], workbookArchives: [] }, revision: 1 } });
    });
    let startup = await context.newPage();
    await require('./dialog-helpers.cjs')(startup);
    const startupBegan = Date.now();
    await startup.goto(base);
    await startup.locator('#shopLoading').waitFor({ state: 'visible' });
    await startup.waitForTimeout(3500);
    assert.equal(await startup.locator('#shopLoading').isVisible(), true, 'A fast response must still show the full preparation sequence');
    const halfway = Number(await startup.getByRole('progressbar').getAttribute('aria-valuenow'));
    assert.ok(halfway >= 30 && halfway <= 65, 'Fast startup must advance gradually instead of jumping to completion');
    await startup.locator('#shopLoading').waitFor({ state: 'hidden' });
    assert.ok(Date.now() - startupBegan >= 8000, 'Startup stays visible for at least eight seconds');
    assert.equal(await startup.locator('#loginScreen').evaluate(el => el.inert), false);
    assert.equal(await startup.locator('#salesSystem').evaluate(el => el.inert && el.hidden), true);
    assert.equal(await startup.evaluate(() => document.activeElement.id), 'loginUsername');

    await startup.reload();
    await startup.waitForFunction(() => { const screen = document.getElementById('loginScreen'); return screen && !screen.inert && !screen.hidden; });
    assert.equal(await startup.locator('#shopLoading').count(), 0, 'Reload must not even create a startup overlay');
    await startup.goto(base);
    await startup.locator('#loginUsername').waitFor({ state: 'visible' });
    assert.equal(await startup.locator('#shopLoading').count(), 0, 'Returning in the same tab must skip startup');
    await startup.locator('#loginUsername').fill('loading-test');
    await startup.locator('#loginPassword').fill('test-password');
    await startup.locator('#loginSubmit').click();
    await startup.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.equal(await startup.locator('#shopLoading').count(), 0, 'Logging in must not replay startup');
    await startup.locator('#btnLogout').click();
    await startup.locator('#confirmOkBtn').click();
    await startup.waitForFunction(() => { const screen = document.getElementById('loginScreen'); return screen && !screen.inert && !screen.hidden; });
    assert.equal(await startup.locator('#shopLoading').count(), 0, 'Logging out must go straight to login');
    assert.equal(new URL(startup.url()).search, '', 'The logout hint is removed from the address');
    await startup.close();

    startup = await context.newPage();
    await startup.emulateMedia({ reducedMotion: 'reduce' });
    const reducedBegan = Date.now();
    await startup.goto(base);
    await startup.waitForTimeout(1000);
    assert.equal(await startup.locator('#shopLoading').isVisible(), true, 'Reduced motion must not dismiss the screen instantly');
    assert.equal(await startup.locator('.shop-board__knife').evaluate(el => getComputedStyle(el).animationName), 'none');
    await startup.locator('#shopLoading').waitFor({ state: 'hidden' });
    assert.ok(Date.now() - reducedBegan >= 8000, 'Reduced motion keeps the minimum reading time');
    await startup.close();

    authenticated = true; holdState = true;
    startup = await context.newPage();
    await startup.goto(base);
    await startup.waitForTimeout(8200);
    assert.equal(await startup.locator('#shopLoading').isVisible(), true, 'Loading must wait for real app data');
    assert.ok(Number(await startup.getByRole('progressbar').getAttribute('aria-valuenow')) < 100);
    assert.equal(await startup.locator('#salesSystem').evaluate(el => el.inert), true);
    holdState = false; releaseState();
    await startup.locator('#shopLoading').waitFor({ state: 'hidden' });
    await startup.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.equal(await startup.locator('#loginScreen').isVisible(), false);
    assert.equal(await startup.evaluate(() => document.activeElement.dataset.tab), 'inventory');
    await startup.reload();
    await startup.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.equal(await startup.locator('#shopLoading').count(), 0, 'Signed-in reload must skip startup');
    await startup.close();

    startup = await context.newPage();
    await require('./dialog-helpers.cjs')(startup);
    await startup.addInitScript(() => {
      Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('Storage blocked'); } });
    });
    await startup.goto(base);
    await startup.locator('#shopLoading').waitFor({ state: 'visible' });
    await startup.reload();
    await startup.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.equal(await startup.locator('#shopLoading').count(), 0, 'Reload skips startup even when storage is blocked');
    await startup.locator('#btnLogout').click();
    await startup.locator('#confirmOkBtn').click();
    await startup.waitForFunction(() => { const screen = document.getElementById('loginScreen'); return screen && !screen.inert && !screen.hidden; });
    assert.equal(await startup.locator('#shopLoading').count(), 0, 'Logout skips startup even when storage is blocked');
    await startup.close();

    failing = true;
    startup = await context.newPage();
    await startup.goto(base);
    await startup.locator('#shopLoading').waitFor({ state: 'hidden' });
    assert.match(await startup.locator('#loginError').textContent(), /local app server is not responding/);
    assert.equal(await startup.locator('#loginScreen').evaluate(el => el.inert), false);
    assert.equal(await startup.locator('#salesSystem').evaluate(el => el.inert && el.hidden), true);
    assert.deepEqual(errors, [], 'No browser JavaScript errors');
    assert.deepEqual(external, [], 'Loading works entirely offline');
    assert.deepEqual(failedAssets, [], 'All local assets resolve');
    console.log('Loading screen passed: first-open timing, reload/login/logout bypass, blocked storage, desktop/mobile layouts, pause/replay, reduced motion, real readiness, failure recovery, and offline assets.');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
