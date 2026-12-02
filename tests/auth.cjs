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
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rmt-auth-'));
  const authFile = path.join(directory, 'auth.json');
  const username = 'test-owner', password = 'only-for-auth-tests';
  saveCredentials(username, password, authFile);
  assert.ok(!fs.readFileSync(authFile, 'utf8').includes(password));
  const db = 'rmt_auth_test_' + Date.now();
  const port = 3038, base = `http://localhost:${port}`;
  const client = new MongoClient('mongodb://127.0.0.1:27017');
  let server, browser;
  try {
    await client.connect();
    const state = { inventory: [], logs: [], workbookArchives: [] };
    await client.db(db).collection('app_state').insertOne({ _id: 'main', state, revision: 7 });
    server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port), MONGODB_DB: db, RMT_AUTH_FILE: authFile }, stdio: 'pipe', windowsHide: true });
    await new Promise((resolve, reject) => {
      server.stdout.once('data', resolve); server.once('error', reject);
      server.once('exit', code => reject(new Error(`Server exited: ${code}`)));
    });
    assert.equal((await fetch(base + '/api/state')).status, 401);
    assert.equal((await fetch(base + '/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, revision: 7 }) })).status, 401);
    assert.equal((await (await fetch(base + '/api/health')).json()).ready, true);
    assert.equal((await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://other.example' }, body: JSON.stringify({ username, password }) })).status, 403);

    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    await require('./dialog-helpers.cjs')(page);
    const errors = []; page.on('pageerror', err => errors.push(err.message));
    await page.goto(base + '/sales.html');
    await page.locator('#loginSubmit:not([disabled])').waitFor();
    assert.equal(await page.locator('#salesSystem').isVisible(), false);
    assert.equal(await page.locator('#loginScreen a').count(), 0);
    assert.ok(await page.locator('.login-logo').evaluate(img => img.complete && img.naturalWidth > 0));
    fs.mkdirSync(path.join(__dirname, '..', '.local', 'previews'), { recursive: true });
    await page.screenshot({ path: '.local/previews/login-desktop.png', fullPage: true });
    await page.locator('#loginUsername').fill(username);
    await page.locator('#loginPassword').fill('wrong-password');
    await page.locator('#loginSubmit').click();
    await page.locator('#loginError').filter({ hasText: 'Incorrect username or password.' }).waitFor();
    assert.equal(await page.locator('#salesSystem').isVisible(), false);
    await page.locator('#togglePassword').click();
    assert.equal(await page.locator('#loginPassword').getAttribute('type'), 'text');
    await page.locator('#togglePassword').click();
    await page.locator('#loginPassword').fill(password);
    await page.addInitScript(() => {
      window.swipeFrames = [];
      function sample() {
        const screen = document.getElementById('loginScreen');
        if (screen && !screen.hidden && screen.classList.contains('is-leaving')) {
          const rect = screen.getBoundingClientRect();
          window.swipeFrames.push({ top: rect.top, height: rect.height, time: performance.now() });
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    await page.evaluate(() => {
      window.sawSwipe = false; window.swipeStarted = 0; window.swipeFinished = 0;
      const screen = document.getElementById('loginScreen');
      screen.addEventListener('transitionrun', e => {
        if (e.target !== screen || e.propertyName !== 'transform') return;
        window.sawSwipe = true; window.swipeStarted = performance.now();
        // A nested transition must never finish the login page's swipe early.
        document.getElementById('loginSubmit').dispatchEvent(new TransitionEvent('transitionend', { bubbles: true, propertyName: 'transform' }));
      });
      screen.addEventListener('transitionend', e => { if (e.target === screen && e.propertyName === 'transform') window.swipeFinished = performance.now(); });
    });
    await page.locator('#loginSubmit').click();
    await page.waitForFunction(() => {
      const screen = document.getElementById('loginScreen'), rect = screen.getBoundingClientRect();
      return !screen.hidden && rect.top < -rect.height * .2 && rect.top > -rect.height * .8;
    });
    assert.equal(await page.locator('#salesSystem').evaluate(el => !el.hidden && el.inert), true);
    await page.screenshot({ path: '.local/previews/login-swipe.png' });
    await page.waitForFunction(() => document.getElementById('loginScreen').hidden);
    assert.equal(await page.evaluate(() => window.sawSwipe), true);
    const swipeTiming = await page.evaluate(() => ({ start: window.swipeStarted, finish: window.swipeFinished, now: performance.now(), duration: getComputedStyle(document.getElementById('loginScreen')).transitionDuration }));
    assert.ok(swipeTiming.finish - swipeTiming.start >= 700, JSON.stringify(swipeTiming));
    console.log('Verified visible swipe duration:', Math.round(swipeTiming.finish - swipeTiming.start), 'ms');
    assert.equal(await page.locator('#salesSystem').isVisible(), true);
    const sessionCookie = (await context.cookies()).find(c => c.name === 'rmt_session');
    assert.ok(sessionCookie.httpOnly); assert.equal(sessionCookie.sameSite, 'Strict');
    assert.equal(await page.evaluate(() => document.cookie.includes('rmt_session')), false);
    assert.equal((await page.request.get(base + '/api/state')).status(), 200);
    const before = await client.db(db).collection('app_state').findOne({ _id: 'main' });
    assert.equal(before.revision, 7); assert.deepEqual(before.state, state);
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('salesSystem').hidden && !document.getElementById('salesSystem').inert);
    assert.equal(await page.locator('#loginScreen').isVisible(), false);
    assert.equal(await page.evaluate(() => window.swipeFrames.length), 0, 'Reloading an existing session must not show a swipe');
    assert.equal(await page.locator('#loginScreen').evaluate(el => el.classList.contains('is-leaving')), false);
    await page.goto(base + '/sales.html?history=1');
    await page.locator('#loginScreen').waitFor({ state: 'hidden' });
    await page.locator('#btnLogout').click();
    await page.locator('#confirmModal').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#confirmTitle').textContent(), 'Log out?');
    assert.equal((await page.request.get(base + '/api/state')).status(), 200);
    await page.locator('#confirmCancelBtn').click();
    assert.equal(await page.locator('#confirmModal').isVisible(), false);
    assert.equal(await page.locator('#salesSystem').isVisible(), true);
    assert.equal((await page.request.get(base + '/api/auth/session')).ok(), true);
    assert.equal((await (await page.request.get(base + '/api/auth/session')).json()).authenticated, true);
    await page.locator('#btnLogout').click();
    await page.locator('#confirmOkBtn').click();
    await page.locator('#loginSubmit:not([disabled])').waitFor();
    assert.equal(await page.locator('#salesSystem').isVisible(), false);
    assert.equal((await page.request.get(base + '/api/state')).status(), 401);
    assert.equal((await fetch(base + '/api/state', { headers: { Cookie: `rmt_session=${sessionCookie.value}` } })).status, 401);
    await page.goBack();
    await page.locator('#loginSubmit:not([disabled])').waitFor();
    assert.equal(await page.locator('#salesSystem').isVisible(), false);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: '.local/previews/login-mobile.png', fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('#loginScreen').evaluate(el => getComputedStyle(el).transitionDuration), '0.8s');
    await page.locator('#loginUsername').fill(username); await page.locator('#loginPassword').fill(password);
    await page.locator('#loginSubmit').click(); await page.locator('#loginScreen').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#salesSystem').isVisible(), true);
    await page.locator('#btnLogout').click(); await page.locator('#confirmOkBtn').click(); await page.locator('#loginSubmit:not([disabled])').waitFor();
    for (let i = 0; i < 5; i++) {
      assert.equal((await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ username, password: 'wrong' }) })).status, 401);
    }
    assert.equal((await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ username, password }) })).status, 429);
    assert.deepEqual(errors, []);
    console.log('PASS: explicit-login swipe, no swipe on session reload, logout cancel/confirm, protected data, cookie security, mobile, reduced motion, throttling, and unchanged database.');
  } finally {
    if (browser) await browser.close();
    if (server && server.exitCode === null) { const ended = once(server, 'exit'); server.kill(); await ended; }
    await client.db(db).dropDatabase(); await client.close();
    fs.unlinkSync(authFile); fs.rmdirSync(directory);
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
