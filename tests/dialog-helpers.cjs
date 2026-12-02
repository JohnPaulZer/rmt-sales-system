// Existing workflow tests acknowledge informational messages as a user would.
// Confirmation dialogs are always handled explicitly by the individual test.
module.exports = async page => {
  await page.addInitScript(() => localStorage.setItem('rmt_walkthrough_v1', 'skipped'));
  await page.addLocatorHandler(page.locator('#confirmModal[open][data-kind="notification"]'), async () => {
    await page.locator('#confirmOkBtn').click();
  });
};
