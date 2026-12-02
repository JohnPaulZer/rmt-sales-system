const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = []; page.on('pageerror', err => errors.push(err.message));
    let authenticated = false, writes = 0;
    let state = { inventory: [{ id: 'walkthrough-item', name: 'KASIM', category: 'Pork', stock: 2, kgs: 20, price: 250, basis: 'kgs', pricePerKg: 250, lowThreshold: 10 }], logs: [], workbookArchives: [] };
    await page.route('**/api/**', async route => {
      const endpoint = new URL(route.request().url()).pathname;
      const method = route.request().method();
      if (endpoint === '/api/auth/login') { authenticated = true; return route.fulfill({ json: { authenticated: true, username: 'tour-user' } }); }
      if (method !== 'GET') writes++;
      if (endpoint === '/api/auth/session') return route.fulfill({ json: { authenticated, username: 'tour-user' } });
      if (endpoint === '/api/settings') return route.fulfill({ json: { settings: { lowStockThreshold: 10 }, revision: 0 } });
      if (endpoint === '/api/state') {
        if (method === 'PUT') state = route.request().postDataJSON().state;
        return route.fulfill({ json: { state, revision: 1 + writes } });
      }
      return route.fulfill({ status: 404, json: { error: 'Unexpected endpoint in walkthrough test' } });
    });
    await page.goto('http://localhost:3000');
    assert.equal(await page.locator('#walkthroughDialog').isVisible(), false);
    await page.locator('#loginUsername').fill('tour-user'); await page.locator('#loginPassword').fill('tour-password');
    await page.locator('#loginSubmit').click();
    const tour = page.locator('#walkthroughDialog');
    const settle = async () => {
      await page.waitForFunction(() => document.getElementById('walkthroughDialog').open && !document.getElementById('walkthroughDialog').hasAttribute('data-moving'));
      await tour.evaluate(async el => { await Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
    };
    await tour.waitFor({ state: 'visible' });
    await settle();
    assert.equal(await tour.evaluate(el => el.matches(':modal')), true);
    assert.equal(await page.locator('#walkthroughCounter').textContent(), '1 of 28');
    assert.equal(await page.locator('#walkthroughBack').isDisabled(), true);
    await page.locator('#walkthroughSkip').click();
    assert.equal(await page.evaluate(() => activeTab), 'inventory');
    await page.reload(); await page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    assert.equal(await tour.isVisible(), false, 'Reload must not replay onboarding');

    await page.locator('#inputName').selectOption('KASIM'); await page.locator('#inputKgs').fill('3.25');
    const layout = () => page.evaluate(() => ({
      header: getComputedStyle(document.querySelector('#salesSystem header')).position,
      padding: getComputedStyle(document.getElementById('salesSystem')).paddingBottom,
      height: document.documentElement.scrollHeight
    }));
    const normalLayout = await layout();
    await page.locator('[data-tab="settings"]').click(); await page.locator('#settingsLowStock').fill('25');
    await page.evaluate(() => LocalDatabase.flush());
    const before = await page.evaluate(() => JSON.stringify({ inventory, logs, cart, workbookArchives }));
    const baselineWrites = writes;
    await page.locator('#startWalkthrough').click();
    const total = Number(await page.locator('#walkthroughProgress').getAttribute('max'));
    assert.ok(total >= 25);
    fs.mkdirSync('.local/previews', { recursive: true });
    let tableSeen = false, weightSeen = false, cartSeen = false;
    for (let index = 0; index < total; index++) {
      await settle();
      if (index === 0) assert.deepEqual(await layout(), normalLayout, 'The walkthrough must preserve the normal page layout');
      if (index === 3) assert.equal(await page.evaluate(() => scrollY), 0, 'An already-visible form control must not be moved to the top');
      assert.equal(await page.locator('#walkthroughCounter').textContent(), `${index + 1} of ${total}`);
      const title = await page.locator('#walkthroughTitle').textContent();
      assert.ok(await page.locator('#walkthroughSpotlight').evaluate(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }), title);
      assert.ok(await page.locator('#walkthroughCard').evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
      if (title.includes('every table column')) {
        tableSeen = true;
        assert.equal(await page.evaluate(() => activeTab), 'inventory');
        assert.match(await page.locator('#walkthroughInstructions').textContent(), /Actions/);
        assert.ok(await page.locator('#tab-inventory table').evaluate(el => el.getBoundingClientRect().top > document.querySelector('#salesSystem header').getBoundingClientRect().bottom + 20), 'The table should remain in its normal position');
        await page.screenshot({ path: '.local/previews/walkthrough-inventory.png' });
      }
      if (title.includes('Review the price and add')) {
        weightSeen = true;
        const beforeCart = await page.evaluate(() => JSON.stringify(cart));
        await page.locator('#walkthroughDemoWeight').fill('3'); await page.locator('[data-tour-demo="add"]').click();
        assert.match(await page.locator('#walkthroughDemoResult').textContent(), /750.00/);
        assert.equal(await page.evaluate(() => JSON.stringify(cart)), beforeCart);
        await page.screenshot({ path: '.local/previews/walkthrough-add-to-cart.png' });
      }
      if (title.includes('Confirm the item')) cartSeen = true;
      await page.locator('#walkthroughNext').click();
    }
    assert.ok(tableSeen && weightSeen && cartSeen);
    assert.equal(await tour.isVisible(), false);
    assert.equal(await page.evaluate(() => activeTab), 'settings');
    assert.equal(await page.locator('#settingsLowStock').inputValue(), '25');
    assert.equal(await page.locator('#inputKgs').inputValue(), '3.25');
    assert.equal(await page.evaluate(() => JSON.stringify({ inventory, logs, cart, workbookArchives })), before);
    assert.equal(writes, baselineWrites, 'Tour must not write app data or preferences');
    assert.equal(await page.evaluate(() => localStorage.getItem('rmt_walkthrough_v1')), 'completed');
    assert.equal(await page.locator('#startWalkthrough').evaluate(el => el === document.activeElement), true);

    await page.locator('#startWalkthrough').click();
    await page.locator('#walkthroughJump').selectOption({ label: 'Add to the sales cart' });
    assert.match(await page.locator('#walkthroughTitle').textContent(), /Find the product/);
    await page.locator('#walkthroughNext').click(); await page.locator('#walkthroughBack').click();
    await settle();
    assert.match(await page.locator('#walkthroughTitle').textContent(), /Find the product/);
    await page.locator('#walkthroughNext').focus(); await page.keyboard.press('Tab');
    assert.equal(await page.locator('#walkthroughSkip').evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Escape'); assert.equal(await tour.isVisible(), false);

    await page.locator('#tab-settings [data-theme-toggle]').click();
    await page.waitForFunction(() => !document.querySelector('[data-theme-toggle][aria-disabled="true"]'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#startWalkthrough').scrollIntoViewIfNeeded();
    const mobileOrigin = await page.evaluate(() => ({ y: scrollY, navX: document.querySelector('#salesSystem nav').scrollLeft }));
    await page.locator('#startWalkthrough').click(); await settle();
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      window.tourScrollSamples = [];
      window.addEventListener('scroll', () => window.tourScrollSamples.push(scrollY));
    });
    await page.locator('#walkthroughJump').selectOption({ label: 'Inventory table' });
    await settle();
    const scrollSamples = await page.evaluate(() => [...new Set(window.tourScrollSamples)]);
    assert.ok(scrollSamples.length > 3, 'An offscreen table must scroll smoothly through intermediate positions');
    assert.equal((await layout()).header, 'sticky', 'Keep the normal sticky header during the tour');
    assert.ok(await page.locator('#walkthroughCard').evaluate(el => { const r = el.getBoundingClientRect(); return r.width <= innerWidth && r.height <= innerHeight && r.bottom <= innerHeight; }));
    assert.ok(await page.locator('#walkthroughSpotlight').evaluate(el => {
      const r = el.getBoundingClientRect(), guide = document.getElementById('walkthroughCard').getBoundingClientRect();
      return r.top > document.querySelector('#salesSystem header').getBoundingClientRect().bottom && (r.top >= guide.bottom || r.bottom <= guide.top);
    }), 'The mobile table must be visible below the header and clear of the guide');
    await page.screenshot({ path: '.local/previews/walkthrough-mobile.png' });
    await page.locator('#walkthroughNext').click(); await settle();
    assert.ok(await page.locator('#inventoryTableBody tr td:last-child').evaluate(el => {
      const r = el.getBoundingClientRect(), container = el.closest('table').parentElement.getBoundingClientRect();
      return r.left >= container.left - 1 && r.right <= container.right + 1;
    }), 'The row actions must be revealed inside the horizontally scrolling table');
    await page.locator('#walkthroughJump').selectOption({ label: 'Import Excel Files' });
    await page.locator('#walkthroughNext').click();
    await settle();
    assert.equal(await page.locator('#importPreviewSection').isVisible(), false, 'Tour must not pretend a file was loaded');
    assert.ok(await page.locator('#walkthroughSpotlight').evaluate(el => el.getBoundingClientRect().height > 0));
    await page.locator('#walkthroughSkip').click();
    assert.deepEqual(await page.evaluate(() => ({ y: scrollY, navX: document.querySelector('#salesSystem nav').scrollLeft })), mobileOrigin, 'Restore the original page and navigation scroll positions');

    await page.locator('#startWalkthrough').click(); await settle();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.locator('#walkthroughJump').selectOption({ label: 'Inventory table' });
    await page.waitForFunction(() => document.getElementById('walkthroughDialog').hasAttribute('data-moving') && scrollY > 0);
    await page.keyboard.press('Escape');
    const cancelledY = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => scrollY), cancelledY, 'Closing mid-scroll must cancel all remaining movement');
    assert.equal(cancelledY, mobileOrigin.y);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#startWalkthrough').click(); await settle();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(50);
    await page.evaluate(() => { window.tourScrollSamples = []; });
    await page.locator('#walkthroughJump').selectOption({ label: 'Inventory table' }); await settle();
    assert.ok(await page.evaluate(() => new Set(window.tourScrollSamples).size <= 1), 'Respect reduced motion without animated scrolling');
    await page.locator('#walkthroughSkip').click();
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('Blocked storage'); }; });
    await page.locator('#startWalkthrough').click(); await page.locator('#walkthroughSkip').click();
    assert.equal(await tour.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('PASS: all 28 steps, normal layout and sticky header, smooth scrolling only when needed, mobile table/action placement, scroll restoration and cancellation, reduced motion, practice cart, no data changes, onboarding/replay, keyboard, empty import state, and blocked storage.');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
