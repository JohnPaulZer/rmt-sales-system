'use strict';
const { chromium } = require('@playwright/test');
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const root = path.resolve(__dirname, '..');
  const app = express();
  app.get('/', (_req, res) => res.sendFile(path.join(root, 'sales.html')));
  for (const dir of ['js', 'css', 'assets']) app.use('/' + dir, express.static(path.join(root, dir)));
  const server = await new Promise(resolve => { const listening = app.listen(0, '127.0.0.1', () => resolve(listening)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, timezoneId: 'America/New_York' });
    const sale = (id, timestamp, amount, totalKgs) => ({ id, type: 'sale', timestamp, amount, totalKgs,
      items: [{ itemId: 'kasim', name: 'KASIM', kgsSold: totalKgs, lineTotal: amount, ratePerKg: amount / totalKgs }] });
    let state = { inventory: [{ id: 'kasim', name: 'KASIM', kgs: 50, stock: 2, price: 100, basis: 'kgs' }], workbookArchives: [], logs: [
      sale('start', '2026-12-15T16:00:00Z', 100, 1),
      { ...sale('end', '2026-12-16T15:59:59Z', 250, 2), discount: 50, items: [
        { itemId: 'kasim', name: 'KASIM', kgsSold: 1, lineTotal: 120, ratePerKg: 120 },
        { itemId: 'liempo', name: 'LIEMPO', kgsSold: 1, lineTotal: 180, ratePerKg: 180 }
      ] },
      sale('before', '2026-12-15T15:59:59Z', 900, 9), sale('after', '2026-12-16T16:00:00Z', 800, 8),
      { ...sale('escape', '2026-12-13', 100, 1), items: [{ name: '<b>Product</b>', kgsSold: 1, lineTotal: 100 }] },
      { id: 'no-items', type: 'imported', readOnly: true, excelRecord: { Type: 'SALE', 'Date & Time': '2026-12-12', 'Amount (PHP)': 675, 'Kgs Change': -3 } },
      { id: 'stock', type: 'add', timestamp: '2026-12-16', amount: 5000, deltaKgs: 10, itemName: 'KASIM' },
      { id: 'imported', type: 'imported', readOnly: true, excelRecord: { Type: 'SALE', 'Date & Time': '2026-12-16', Details: '<b>Imported sale</b>', 'Amount (PHP)': 1200.5, 'Kgs Change': -3 } }
    ] };
    await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await context.route('**/api/auth/session', route => route.fulfill({ json: { authenticated: true, username: 'daily-test' } }));
    await context.route('**/api/settings', route => route.fulfill({ json: { settings: { lowStockThreshold: 10 }, revision: 0 } }));
    await context.route('**/api/app-info', route => route.fulfill({ json: { version: require('../package.json').version } }));
    await context.route('**/api/state', route => {
      if (route.request().method() === 'PUT') { state = route.request().postDataJSON().state; return route.fulfill({ json: { revision: 2 } }); }
      return route.fulfill({ json: { state, revision: 1, businessId: 'meatshop' } });
    });
    await context.route('**/api/business-state?business=trading', route => route.fulfill({ json: { state: { inventory: [], logs: [sale('trading', '2026-12-16', 99999, 10)], workbookArchives: [] }, revision: 1, businessId: 'trading' } }));
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await require('./dialog-helpers.cjs')(page);
    const ready = () => page.waitForFunction(() => !document.getElementById('salesSystem').inert);
    await page.goto(base); await ready();
    await page.locator('#dailySalesNav').click();
    const choose = async date => { await page.locator('#dailySalesDate').fill(date); await page.locator('#dailySalesDate').dispatchEvent('change'); };
    await choose('2026-12-16');
    assert.equal(await page.locator('#inventorySummary').isVisible(), false, 'All-time totals must not appear as daily totals');
    assert.equal(await page.locator('#dailySalesCount').textContent(), '3');
    assert.equal(await page.locator('#dailySalesTotal').textContent(), '₱1,550.50');
    assert.match(await page.locator('#dailySalesWeight').textContent(), /^6 kg$/);
    assert.equal(await page.locator('#dailySalesTableBody tr').count(), 3);
    assert.match(await page.locator('#dailySalesTableBody').textContent(), /12:00 AM/);
    assert.match(await page.locator('#dailySalesTableBody').textContent(), /11:59 PM/);
    assert.equal(await page.locator('#dailySalesTableBody b').count(), 0, 'Imported text is escaped');
    const items = page.locator('#dailySalesItemList');
    const kasim = items.locator('details').filter({ hasText: 'KASIM' });
    assert.equal(await items.locator('summary').count(), 2);
    assert.match(await kasim.locator('summary').innerText(), /2 receipts/);
    assert.equal(await kasim.locator('summary .daily-item-weight').textContent(), '2 kg');
    assert.match(await kasim.locator('summary .daily-item-gross').textContent(), /₱220\.00$/);
    assert.match(await kasim.locator('summary .daily-item-net').textContent(), /₱200\.00$/);
    assert.match(await items.locator('summary').last().innerText(), /LIEMPO[\s\S]*₱150.00/);
    assert.match(await page.locator('#dailySalesItemNotice').textContent(), /discounts[\s\S]*₱1,200.50/);
    await kasim.locator('summary').click();
    assert.equal(await kasim.locator('li:visible').count(), 2);
    assert.match(await kasim.locator('li').last().innerText(), /11:59 PM[\s\S]*₱120\.00\/kg[\s\S]*end[\s\S]*₱120\.00[\s\S]*₱100\.00/);
    assert.match(await page.locator('[data-sales-date="2026-12-16"]').getAttribute('aria-label'), /3 sales/);
    await page.locator('[data-sales-date="2026-12-15"]').click();
    assert.equal(await page.locator('#dailySalesTotal').textContent(), '₱900.00');
    assert.equal(await items.locator('summary').count(), 1);
    assert.equal(await items.locator('.daily-item-gross').count(), 0);
    assert.match(await kasim.locator('summary').innerText(), /₱900.00/);
    assert.equal(await page.locator('#dailySalesItemNotice').isVisible(), false);
    await choose('2026-12-13');
    assert.equal(await items.locator('b').count(), 0, 'Product names are escaped');
    assert.match(await items.innerText(), /<b>Product<\/b>/);
    await choose('2026-12-12');
    assert.equal(await page.locator('#dailySalesItemHead').isVisible(), false);
    assert.equal(await items.locator('summary').count(), 0);
    assert.match(await page.locator('#dailySalesItemNotice').innerText(), /₱675\.00 from 1 sale/);
    await choose('2026-12-14');
    assert.equal(await page.locator('#dailySalesTotal').textContent(), '₱0.00');
    assert.match(await page.locator('#dailySalesTableBody').textContent(), /No sales recorded/);
    assert.equal(await page.locator('#dailySalesItems').isVisible(), false);
    assert.equal(await items.locator('summary').count(), 0);
    await choose('2024-01-31'); await page.locator('#dailySalesNext').click();
    assert.equal(await page.locator('#dailySalesDate').inputValue(), '2024-02-29');
    assert.equal(await page.locator('[data-sales-date]').count(), 29);
    await page.locator('#dailySalesPrev').click();
    assert.equal(await page.locator('#dailySalesDate').inputValue(), '2024-01-29');
    await page.locator('#dailySalesToday').click();
    assert.equal(await page.locator('#dailySalesDate').inputValue(), await page.evaluate(() => DailySalesCore.dayKey(new Date())));
    const before = Number((await page.locator('#dailySalesTotal').textContent()).replace(/[₱,]/g, ''));
    const priorItems = await items.textContent();
    await page.locator('[data-tab="sales"]').click();
    await page.locator('[data-action="open-sale-kg"]').first().click();
    await page.locator('#saleKgInput').fill('2'); await page.locator('#saleKgSubmitBtn').click();
    await page.locator('#btnCompleteSale').click();
    await page.locator('#receiptModal').waitFor();
    await page.evaluate(() => LocalDatabase.flush());
    const soldId = state.logs[0].id;
    await page.locator('[data-action="close-receipt"]').first().click();
    await page.locator('#dailySalesNav').click();
    assert.equal(Number((await page.locator('#dailySalesTotal').textContent()).replace(/[₱,]/g, '')), before + 200);
    assert.match(await kasim.locator('li').filter({ hasText: soldId }).textContent(), /₱200.00/);
    await page.locator('[data-tab="logs"]').click();
    await page.locator(`[data-log-id="${soldId}"]`).click(); await page.locator('#confirmOkBtn').click();
    await page.evaluate(() => LocalDatabase.flush());
    await page.locator('#dailySalesNav').click();
    assert.equal(Number((await page.locator('#dailySalesTotal').textContent()).replace(/[₱,]/g, '')), before);
    assert.equal(await items.textContent(), priorItems);
    await choose('2026-12-16');
    await kasim.locator('summary').press('Enter');
    assert.equal(await kasim.locator('li:visible').count(), 2);
    fs.mkdirSync('.local/previews', { recursive: true });
    await page.screenshot({ path: '.local/previews/daily-sales-light.png', fullPage: true });
    await page.locator('#salesSystem header [data-theme-toggle]').click();
    await page.waitForFunction(() => !document.querySelector('[data-theme-toggle][aria-disabled="true"]'));
    await page.screenshot({ path: '.local/previews/daily-sales-dark.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: '.local/previews/daily-sales-mobile.png', fullPage: true });
    await page.locator('#businessSelector').selectOption('trading'); await page.locator('#confirmOkBtn').click();
    await page.waitForURL('**/?business=trading'); await ready();
    assert.equal(await page.locator('#dailySalesNav').isVisible(), false);
    await page.evaluate(() => switchTab('daily-sales'));
    assert.equal(await page.locator('#tab-daily-sales').isVisible(), false);
    assert.equal(await page.locator('#dailySalesTableBody').count(), 0);
    assert.equal(await items.count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS: calendar, daily and item totals, receipt details, new sale/undo refresh, escaped text, responsive themes and Meatshop-only visibility.');
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
