const {chromium}=require('@playwright/test');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', err => errors.push(err.message));
    await page.goto('http://localhost:3000');
    await page.locator('#loginSubmit:not([disabled])').waitFor();
    assert.equal(await page.locator('#salesSystem').isVisible(), false);
    assert.equal((await page.request.get('http://localhost:3000/api/state')).status(), 401);
    assert.deepEqual(errors, []);
    console.log('PASS: live app displays login and protects saved records.');
  } finally { await browser.close(); }
})().catch(err => { console.error(err.message); process.exitCode = 1; });
