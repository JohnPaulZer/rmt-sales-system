const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ colorScheme: 'light', viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', err => errors.push(err.message));
    let authenticated = false;
    // All data is an isolated browser fixture; never read or write the user's records.
    await page.route('**/api/auth/session', route => route.fulfill({ json: { authenticated, username: authenticated ? 'theme-test' : null } }));
    await page.route('**/api/state', route => route.fulfill({ json: { state: { inventory: [], logs: [], workbookArchives: [] }, revision: 1 } }));
    await page.route('**/api/settings', route => route.fulfill({ json: { settings: { lowStockThreshold: 10 }, revision: 0 } }));
    await page.addInitScript(() => {
      window.themeReveals = [];
      window.themeFades = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function(frames, options) {
        const animation = animate.call(this, frames, options);
        if (options?.pseudoElement === '::view-transition-new(root)') {
          window.themeReveals.push({ frames, options });
          window.themeAnimation = animation;
        } else if (this === document.documentElement && Array.isArray(frames) && 'opacity' in frames[0]) {
          window.themeFades.push({ frames, options });
          window.themeAnimation = animation;
        }
        return animation;
      };
    });
    await page.goto('http://localhost:3000');
    await page.locator('#loginSubmit:not([disabled])').waitFor();
    const theme = () => page.locator('html').getAttribute('data-theme');
    const settled = () => page.waitForFunction(() => !document.querySelector('[data-theme-toggle][aria-disabled="true"]'));
    const loginToggle = page.locator('#loginScreen [data-theme-toggle]');
    assert.equal(await theme(), 'light');
    await loginToggle.click();
    await page.waitForFunction(() => window.themeAnimation?.playState === 'running' && window.themeAnimation.currentTime > 100 && window.themeAnimation.currentTime < 500);
    fs.mkdirSync('.local/previews', { recursive: true });
    await page.screenshot({ path: '.local/previews/theme-circular-reveal.png' });
    await settled();
    assert.equal(await page.evaluate(() => window.themeAnimation.playState), 'finished');
    assert.equal(await theme(), 'dark');
    assert.equal(await loginToggle.getAttribute('aria-label'), 'Switch to light mode');
    assert.equal(await page.evaluate(() => localStorage.getItem('rmt_theme')), 'dark');
    assert.equal(await page.evaluate(() => window.themeReveals.length), 1);
    assert.ok(await page.evaluate(() => window.themeReveals[0].frames.clipPath[0].startsWith('circle(0px')));
    fs.mkdirSync('.local/previews', { recursive: true });
    await page.screenshot({ path: '.local/previews/theme-login-dark.png' });
    await page.reload(); await page.locator('#loginSubmit:not([disabled])').waitFor();
    assert.equal(await theme(), 'dark');
    await loginToggle.focus(); await page.keyboard.press('Enter'); await settled();
    assert.equal(await theme(), 'light');
    await page.screenshot({ path: '.local/previews/theme-login-light.png' });

    authenticated = true;
    await page.reload(); await page.waitForFunction(() => !document.getElementById('salesSystem').hidden && !document.getElementById('salesSystem').inert);
    const headerToggle = page.locator('#salesSystem header [data-theme-toggle]');
    const header = page.locator('#salesSystem header');
    const lightColor = await header.evaluate(el => getComputedStyle(el).backgroundColor);
    await headerToggle.click(); await settled();
    assert.equal(await theme(), 'dark');
    assert.notEqual(await header.evaluate(el => getComputedStyle(el).backgroundColor), lightColor);
    assert.equal(await page.locator('#inputName').evaluate(el => getComputedStyle(el).color), 'rgb(241, 233, 223)');
    await page.screenshot({ path: '.local/previews/theme-sales-dark.png', fullPage: true });
    for (const tab of ['sales', 'logs', 'import', 'inventory']) {
      await page.locator(`[data-tab="${tab}"]`).click();
      assert.equal(await page.locator(`#tab-${tab}`).isVisible(), true);
    }
    await page.locator('#btnLogout').click();
    assert.equal(await page.locator('#confirmModal > div').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(33, 29, 25)');
    await page.locator('#confirmCancelBtn').click();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const count = await page.evaluate(() => window.themeReveals.length);
    await headerToggle.click(); await settled();
    assert.equal(await theme(), 'light');
    assert.equal(await page.evaluate(() => window.themeReveals.length), count);
    assert.equal(await page.evaluate(() => window.themeFades.length), 1);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => { document.startViewTransition = undefined; });
    await headerToggle.click(); await settled();
    assert.equal(await theme(), 'dark');
    assert.equal(await page.evaluate(() => window.themeFades.length), 2);
    await page.evaluate(() => { document.startViewTransition = () => { throw new Error('Transition unavailable'); }; });
    await headerToggle.click(); await settled();
    assert.equal(await theme(), 'light');
    assert.equal(await page.evaluate(() => window.themeFades.length), 3);
    await headerToggle.click(); await settled();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: '.local/previews/theme-sales-mobile.png', fullPage: true });

    const blockedStorage = await browser.newContext({ colorScheme: 'dark' });
    await blockedStorage.addInitScript(() => {
      Storage.prototype.getItem = () => { throw new Error('Storage unavailable'); };
      Storage.prototype.setItem = () => { throw new Error('Storage unavailable'); };
    });
    const fallback = await blockedStorage.newPage();
    fallback.on('pageerror', err => errors.push(err.message));
    await fallback.goto('http://localhost:3000');
    await fallback.locator('#loginSubmit:not([disabled])').waitFor();
    assert.equal(await fallback.locator('html').getAttribute('data-theme'), 'dark');
    await fallback.locator('#loginScreen [data-theme-toggle]').click();
    await fallback.waitForFunction(() => !document.querySelector('[data-theme-toggle][aria-disabled="true"]'));
    assert.equal(await fallback.locator('html').getAttribute('data-theme'), 'light');
    assert.deepEqual(errors, []);
    console.log('PASS: running circular reveal, completed animation, persisted themes, keyboard, dialogs, mobile, reduced-motion fade, unsupported/failed transition fades, and blocked storage.');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
