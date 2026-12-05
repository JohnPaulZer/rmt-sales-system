'use strict';
const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const express = require('express');
const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const root = path.resolve(__dirname, '..');
  const app = express();
  app.get('/', (_req, res) => res.sendFile(path.join(root, 'sales.html')));
  for (const dir of ['js', 'css', 'assets']) app.use('/' + dir, express.static(path.join(root, dir)));
  const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const key = 'rmt_remembered_username_v1', now = 1800000000000, duration = 15 * 24 * 60 * 60 * 1000;
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 940 } });
    let authenticated = false;
    // All API responses are fixtures: the test never reads or changes shop records.
    await context.route('**/api/auth/session', route => route.fulfill({ json: { authenticated, username: authenticated ? 'remember-owner' : null } }));
    await context.route('**/api/auth/login', route => {
      const credentials = route.request().postDataJSON();
      if (credentials.username !== 'remember-owner' || credentials.password !== 'test-password') return route.fulfill({ status: 401, json: { error: 'Incorrect username or password.' } });
      authenticated = true;
      return route.fulfill({ json: { authenticated, username: 'remember-owner' } });
    });
    await context.route('**/api/auth/logout', route => { authenticated = false; return route.fulfill({ json: { authenticated } }); });
    await context.route('**/api/settings', route => route.fulfill({ json: { settings: { lowStockThreshold: 10 }, revision: 1 } }));
    await context.route('**/api/state', route => route.fulfill({ json: { state: { inventory: [], logs: [], workbookArchives: [] }, revision: 1 } }));
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await require('./dialog-helpers.cjs')(page);
    await page.addInitScript(now => { Date.now = () => Number(sessionStorage.getItem('test-clock') || now); }, now);
    const ready = () => page.waitForFunction(() => !document.getElementById('loginScreen').inert && !document.getElementById('loginScreen').hidden && !document.getElementById('loginSubmit').disabled);
    const reload = async () => { await page.reload(); await ready(); };
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const login = async (remember, password = 'test-password') => {
      await page.locator('#loginUsername').fill('  remember-owner  ');
      await page.locator('#loginPassword').fill(password);
      await page.locator('#rememberUsername').setChecked(remember);
      await page.locator('#loginSubmit').click();
      if (password === 'test-password') await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
      else await page.locator('#loginError').filter({ hasText: 'Incorrect username or password.' }).waitFor();
    };
    const logout = async () => {
      await page.locator('#btnLogout').click(); await page.locator('#confirmOkBtn').click(); await ready();
    };
    const blank = async () => {
      assert.equal(await page.locator('#loginUsername').inputValue(), '');
      assert.equal(await page.locator('#rememberUsername').isChecked(), false);
      assert.equal(await page.locator('#loginPassword').inputValue(), '');
      assert.equal(await saved(), null);
    };
    await page.goto(base + '/?signed-out=1'); await ready(); await blank();
    await login(false); await logout(); await blank();
    await login(true, 'wrong-password'); assert.equal(await saved(), null, 'Failed login must not save a username');
    await login(true);
    assert.deepEqual(await saved(), { username: 'remember-owner', expiresAt: now + duration }, 'Store only the canonical username and exactly 15 days of expiry');
    await logout();
    assert.equal(await page.locator('#loginUsername').inputValue(), 'remember-owner');
    assert.equal(await page.locator('#rememberUsername').isChecked(), true);
    assert.equal(await page.locator('#loginPassword').inputValue(), '');
    assert.equal(await page.locator('#salesSystem').isVisible(), false, 'Remembering a username must not sign the user in');
    await page.evaluate(time => sessionStorage.setItem('test-clock', time), String(now + duration - 1));
    await reload();
    assert.equal(await page.locator('#loginUsername').inputValue(), 'remember-owner', 'Keep the username until the expiry instant');
    assert.equal((await saved()).expiresAt, now + duration, 'Opening login must not extend expiry');
    await page.evaluate(time => sessionStorage.setItem('test-clock', time), String(now + duration));
    await reload(); await blank();
    await login(true); await logout();
    await page.locator('#rememberUsername').uncheck();
    assert.equal(await saved(), null, 'Opting out clears the saved username immediately');
    await reload(); await blank();
    for (const invalid of ['{broken', JSON.stringify({ username: 12, expiresAt: now + duration * 2 }), JSON.stringify({ username: 'remember-owner', expiresAt: 'forever' })]) {
      await page.evaluate(({ key, invalid }) => localStorage.setItem(key, invalid), { key, invalid });
      await reload(); await blank();
    }
    fs.mkdirSync(path.join(root, '.local/previews'), { recursive: true });
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => localStorage.setItem('rmt_theme', theme), theme); await reload();
      await page.locator('#rememberUsername').check();
      assert.equal(await page.locator('#rememberUsername').isChecked(), true);
      await page.screenshot({ path: path.join(root, `.local/previews/remember-username-${theme}.png`) });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(root, '.local/previews/remember-username-mobile.png') });
    await page.addInitScript(key => {
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (...args) {
          if (args[0] === key) throw new Error('Storage blocked');
          return original.apply(this, args);
        };
      }
    }, key);
    await reload(); await login(true); await logout();
    assert.equal(await page.locator('#loginUsername').inputValue(), '');
    assert.deepEqual(errors, []);
    console.log('PASS: unchecked default, failed-login protection, username-only storage, logout, exact 15-day expiry, no auto-login, opt-out, malformed/blocked storage, and dark/light/mobile checkbox layouts.');
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
