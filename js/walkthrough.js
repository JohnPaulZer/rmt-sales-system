'use strict';
const Walkthrough = (() => {
  const key = 'rmt_walkthrough_v1';
  const steps = [
    { section: 'Welcome', tab: 'inventory', target: '#salesSystem header', title: 'Welcome to Ricky’s Meat Shop', intro: 'Learn the daily workflow, from receiving stock to saving a sale and making a backup.', items: ['Use Next and Back to move at your own pace, or jump directly to a section.', 'The highlighted area shows where each feature is. Read the instructions here; the shop controls are locked while the tour is open.', 'Choose Skip tour or press Escape to return to your work.'], tip: 'This tour does not add stock, record sales, upload files, or change your account. Replay it anytime in Settings.' },
    { section: 'Navigation', tab: 'inventory', target: '#salesSystem nav', title: 'Find the right section', intro: 'First choose a business in the header. Inventory, sales, logs, and Excel backups belong only to the selected business. The tabs separate the main jobs in that business.', items: ['Inventory & Stocks: manage products and deliveries. Compute Sales: prepare and record a sale.', 'Sales & Stock Logs: review activity. Import Excel Files: load sheets and view original workbooks.', 'Settings: manage your login, preferences, backups, and this walkthrough. On a narrow screen, swipe the tab bar sideways to find all tabs.'] },
    { section: 'Inventory & Stocks', tab: 'inventory', target: '#inventorySummary', title: 'Read the stock summary', intro: 'The summary cards give you a quick view of the records currently displayed.', items: ['Total Items counts products; Boxes and Remaining Weight show stock quantities.', 'Stock Value uses the remaining kilograms and each product’s per-kilogram rate. Total Sales shows recorded sales.', 'Use the category filter below to inspect a particular group. Low-stock counts help you see what needs attention.'], tip: 'Boxes and kilograms are separate quantities. A weight-based sale reduces kilograms; it does not automatically reduce the box count.' },
    { section: 'Inventory & Stocks', tab: 'inventory', target: '#inputName', title: 'Add a product', intro: 'Start with Add Product / Receive Stock.', items: ['Choose a product from the Product dropdown. Names include the supplied catalog and imported products.', 'Enter the available boxes and weight in kilograms, then set the price, pricing basis, and category.', 'Set the low-stock alert and click Add Item. A success modal confirms the action.'], tip: 'Example: a new delivery containing 2 boxes and 20 kg should be entered as 2 boxes and 20 kg, not as a price or a combined quantity.' },
    { section: 'Inventory & Stocks', tab: 'inventory', target: '#inputPrice', title: 'Choose the correct price basis', intro: 'The price selector tells the system what your entered price means.', items: ['Choose / kg when entering the price for one kilogram.', 'Choose / box when entering the price for a whole box. The rate is calculated using the entered boxes and weight.', 'Check the Rate badge before saving, especially when using box pricing.'], tip: 'Example: ₱2,000 per 10 kg box gives ₱200/kg. Enter stock and weight accurately so the sales rate is correct.' },
    { section: 'Inventory & Stocks', tab: 'inventory', target: '#inputKgs', title: 'Receive more stock', intro: 'Selecting an existing product changes the form into Receive Stock.', items: ['Select the existing product instead of creating a second entry with a slightly different name.', 'Enter only the NEW boxes and kilograms received. Review the remaining + received hint.', 'Click Add Stock. The delivery is recorded in the logs and added to the existing balance.'], tip: 'If 12 kg remain and 5 kg arrive, enter 5 kg. The resulting balance is 17 kg. Use Edit when you need to set a corrected balance directly.' },
    { section: 'Inventory & Stocks', tab: 'inventory', target: '#inventorySearch', title: 'Find and maintain products', intro: 'The inventory table is your day-to-day stock list.', items: ['Search by product name and use the category and stock-status filters to narrow the list.', 'Review weight, price per kg, stock value, and the In Stock / Low Kgs / Out of Kgs labels.', 'Use each row’s available actions to edit, add, deduct, or delete stock. Review any confirmation before proceeding.'], tip: 'Clear All Data also clears retained workbooks. Make an export first. Sample Data is for trying the app, not for restoring your real shop records.' },
    { section: 'Inventory table', tab: 'inventory', target: '#tab-inventory table', title: 'Understand every table column', intro: 'Each row represents one product. Scroll the table sideways on smaller screens to see all seven columns.', items: ['Item Name identifies the product and category. Boxes is the box count; Weight (kg) is the remaining sellable weight.', 'Price / kg is the selling rate per kilogram. Value is remaining weight × rate, not money already earned from sales.', 'Status compares the weight to the product’s alert threshold: In Stock, Low Kgs, Out of Kgs, or Not specified. Actions are at the far right.'], example: 'inventory', tip: 'A dash means the quantity or price was not specified; it is not automatically zero.' },
    { section: 'Inventory table', tab: 'inventory', target: '#inventoryTableBody tr td:last-child', fallback: '#tab-inventory table', title: 'Use the row actions correctly', intro: 'The Actions column works on that row’s product only. Buttons appear when inventory contains products.', items: ['+ Add records incoming boxes or kilograms. - Minus deducts stock for adjustments such as waste; it is different from recording a customer sale.', 'Edit opens the product in the form above and sets the balance and details directly. It does not mean “add a delivery.”', 'Del deletes the selected product after confirmation. Review the product name before accepting.'], tip: 'For example, use + Add for a 5 kg delivery. Use Compute Sales for a customer buying 2 kg so revenue and a sales log are recorded.' },
    { section: 'Add to the sales cart', tab: 'sales', target: '#posProductGrid', title: '1. Find the product to sell', intro: 'Compute Sales has product cards and a Current Sale cart. On a phone the cart is below the product list.', items: ['Search by name or select a category to find a product.', 'Read the card’s product name, price per kilogram, and available kilograms.', 'Click the card or its Add weight button. An Out of stock button is disabled; products need available weight and a price to be sold.'], tip: 'If no products appear, check the search/category filters and add or import stock in Inventory & Stocks first.' },
    { section: 'Add to the sales cart', tab: 'sales', target: '#posProductGrid button[data-action="open-sale-kg"]:not(:disabled)', fallback: '#posProductGrid', title: '2. Open Add weight', intro: 'Add weight opens a dialog for the selected product; clicking it alone does not add anything to the cart.', items: ['Check the product name, available kilograms, boxes, and price per kg at the top of the dialog.', 'Enter the customer’s requested weight in kilograms. The +0.5, +1, +5, and +10 buttons increase it.', 'All fills the weight still available after quantities already in the cart. Clear empties the weight field; Cancel closes the dialog.'], tip: 'You enter weight, not the amount of money. For a customer buying 2 kg, enter 2.' },
    { section: 'Add to the sales cart', tab: 'sales', target: '#posProductGrid', title: '3. Review the price and add to cart', intro: 'In the weight dialog, review the computed price and remaining-stock preview, then click Add to Sale.', items: ['For example, KASIM at ₱250/kg with 2 kg entered gives a ₱500 line price.', 'Click Add to Sale to place the product in Current Sale, then acknowledge the notification.', 'Try the practice example below. It affects only this walkthrough, not your actual cart or inventory.'], example: 'weight', tip: 'Stock is not deducted at Add to Sale. It is deducted when you click Complete Sale.' },
    { section: 'Add to the sales cart', tab: 'sales', target: '#posCartList', title: '4. Confirm the item is in Current Sale', intro: 'The Current Sale area lists the products you have added.', items: ['Check the product name, kilograms sold, rate per kg, and line price.', 'Repeat Add weight → enter kilograms → Add to Sale for another product. A product already in the cart shows Add more on its card.', 'Multiple entries of the same product are checked together against stock. Reduce quantities if their combined weight exceeds what is available.'], example: 'cart', tip: 'Your real cart may be empty during the tour. No practice items are inserted into it.' },
    { section: 'Compute Sales', tab: 'sales', target: '#posCartList', title: 'Review the current sale', intro: 'Check the cart before completing the transaction.', items: ['Verify each product and its kilograms sold. Adjust quantities or remove a line if needed.', 'The system totals multiple entries for the same product when checking available stock.', 'Clear Cart removes the prepared cart; it does not undo a previously completed sale.'], tip: 'Stock warnings mean the combined requested weight is greater than the remaining stock. Reduce the weight before completing the sale.' },
    { section: 'Compute Sales', tab: 'sales', target: '#posDiscount', title: 'Check discounts and charges', intro: 'Discount and Extra are peso amounts, not percentages.', items: ['Enter the peso discount, if any. Enter an extra charge only when it applies.', 'Review the total kilograms and Net Total.', 'Make sure the amount matches what you intend to charge the customer.'], tip: 'Example: 2 kg × ₱250/kg = ₱500. A ₱20 discount and ₱10 extra charge produce a ₱490 net total.' },
    { section: 'Compute Sales', tab: 'sales', target: '#btnCompleteSale', title: 'Complete the sale and receipt', intro: 'Complete Sale records the transaction and updates inventory.', items: ['Click Complete Sale only after checking the cart and amount.', 'The app deducts the sold kilograms, records a sales log, and opens the receipt summary.', 'Acknowledge the notification, review the receipt, and use Copy Receipt when needed.'], tip: 'The receipt summarizes products, weights, rates, adjustments, and the net total. Review Sales & Stock Logs if you need to correct a recorded transaction.' },
    { section: 'Sales & Stock Logs', tab: 'logs', target: '#logFilter', title: 'Review history and undo mistakes', intro: 'Logs explain how stock and sales changed over time.', items: ['Filter by All Transactions, Sales Only, Stock Additions, or Stock Deductions.', 'Read the date, details, quantity changes, and amount to identify the exact transaction.', 'Where Undo is available, read its confirmation carefully before restoring balances.'], tip: 'Undo changes real balances. Check the selected record and your current stock before confirming. Some imported historical records do not have an undo action.' },
    { section: 'Import Excel Files', tab: 'import', target: '#dropZone', title: 'Choose and review a workbook', intro: 'Excel import helps you bring stock records into the system.', items: ['Choose or drop an .xlsx, .xls, or .csv file into the upload area.', 'After loading, select a sheet and review the preview before importing.', 'Ensure formulas have been calculated and saved in Excel; imports use saved formula results.'], tip: 'Loading a file shows a preview. It does not change inventory until you run an import. File selection is not required for this walkthrough.' },
    { section: 'Import Excel Files', tab: 'import', target: '#importMode', fallback: '#dropZone', title: 'Choose the correct import mode', intro: 'The import controls appear after you load a workbook.', items: ['Update Stock Balances uses the latest dated balance for each product instead of adding historical snapshots together.', 'Add New Delivery to Remaining Stock adds incoming amounts. Choose the delivery sheet and use Import Selected Sheet.', 'Replace Current Inventory replaces the stock list after confirmation. Export a backup first.'], tip: 'For RMT restock sheets, the added amount comes from ADD KILO, not the already-combined TOTAL KILO. Previously imported deliveries are skipped to avoid double counting.' },
    { section: 'Import Excel Files', tab: 'import', target: '#mapNameCol', fallback: '#dropZone', title: 'Map columns and apply the import', intro: 'The preview and column selectors help you check that the correct values will be imported.', items: ['For a selected sheet, check Product Name, Boxes, Weight, and Price column mappings.', 'Import Selected Sheet uses the chosen sheet and mappings. Import All Sheets detects each sheet automatically.', 'Read the result modal and return to Inventory & Stocks to verify the resulting balances.'], tip: 'For deliveries in a multi-sheet workbook, choose the delivery sheet rather than importing all historical sheets as new stock.' },
    { section: 'Import Excel Files', tab: 'import', target: '#savedWorkbookSelector', title: 'Find your original workbooks', intro: 'The app keeps imported original files so you can refer back to them.', items: ['Choose a workbook from the saved-workbook selector.', 'Review its sheets and rows in the preview.', 'Use Download original file to retrieve the original workbook, including its saved formatting and formulas.'], tip: 'An original workbook is the source file. Export .xlsx creates a new report containing the current application records.' },
    { section: 'Backups', tab: 'settings', target: '#settingsExportBackup', title: 'Make regular backups', intro: 'Use Export backup in Settings or Export .xlsx in the header.', items: ['Download the export and keep a dated copy outside the application folder, such as on a backup drive.', 'Exports contain current inventory, logs, source sheets, and a backup of retained workbook data.', 'To restore an application export, open Excel import, review the import mode, and use Import All Sheets.'], tip: 'Workbook exports do not include your login account or global shop preferences. For a full computer transfer, follow the desktop guide to preserve the login and shop preferences too.' },
    { section: 'Settings', tab: 'settings', target: '#accountSettingsForm', title: 'Change your username or password', intro: 'Login account settings apply to the single shop account.', items: ['Edit the username if needed and enter your CURRENT password.', 'To change the password, enter the new password twice. Use at least 8 characters. Leave both new-password fields blank to keep it.', 'Click Save login details and acknowledge the result. This browser stays signed in; other browser sessions must sign in again.'], tip: 'Use the updated credentials on your next login. The walkthrough never reads or changes your password.' },
    { section: 'Settings', tab: 'settings', target: '#settingsLowStock', title: 'Set your default stock alert', intro: 'Choose the default low-stock threshold for new manually added products.', items: ['Enter a threshold in kilograms, then click Save preferences.', 'The new default is used when you next add a product manually.', 'Existing products and Excel imports keep their own thresholds. Edit a product to change its individual alert.'], tip: 'If another tab changed the preferences, use Reload settings before saving again.' },
    { section: 'Settings', tab: 'settings', target: '#tab-settings [data-theme-toggle]', title: 'Choose a comfortable appearance', intro: 'The sun/moon button switches between light and dark mode.', items: ['Use the control in Settings or the header to switch themes.', 'Your choice is remembered in this browser, including on the login screen.', 'The theme changes appearance only; it does not change product data or prices.'], tip: 'The circular reveal uses a fade when the browser cannot run it or reduced motion is enabled.' },
    { section: 'Settings', tab: 'settings', target: '#databaseStatus', title: 'Check that your work is saved', intro: 'Data & backups shows the database save status.', items: ['Saving means an update is still being sent. Saved to local database confirms the save completed.', 'Check database connection tests whether the database is available; it does not by itself confirm every change was saved.', 'If a save fails, read the error modal and export a backup before reloading or leaving.'], tip: 'The database stores your records. Browser backup is a fallback, not a replacement for regular exports.' },
    { section: 'Daily use', tab: 'inventory', target: '#btnLogout', title: 'Notifications, logout, and next startup', intro: 'Finish the day with saved records and a backup.', items: ['Read modal notifications and click OK. For a confirmation, Cancel leaves the action unapplied.', 'Click Log out and confirm. The app waits for pending saves; the desktop window also waits for pending saves when you close it.', 'Next time, open the Ricky’s Meat Shop desktop shortcut. It starts the local server and database and opens the app window.'], tip: 'The installed desktop app includes its styling and database. It works without internet; keep regular backups on another drive.' },
    { section: 'Finish', tab: 'settings', target: '#startWalkthrough', title: 'You’re ready to use the system', intro: 'Your everyday routine is receive stock → prepare a sale → review logs → export a backup.', items: ['Check quantities and prices before saving stock or completing sales.', 'Use Settings to manage login details, preferences, and database status.', 'Return here and click Start walkthrough whenever you need a refresher. You can jump straight to a section.'], tip: 'Choose Finish to return to the section you were using. Your records and unfinished forms stay as they were.' }
  ];
  const dialog = document.getElementById('walkthroughDialog');
  const card = document.getElementById('walkthroughCard');
  const spotlight = document.getElementById('walkthroughSpotlight');
  const jump = document.getElementById('walkthroughJump');
  const back = document.getElementById('walkthroughBack');
  const next = document.getElementById('walkthroughNext');
  let index = 0, origin = null, target = null, offered = false, positionFrame = 0, renderVersion = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));
  const sections = [...new Set(steps.map(step => step.section))];
  sections.forEach(section => {
    const option = document.createElement('option'); option.value = steps.findIndex(step => step.section === section); option.textContent = section; jump.append(option);
  });
  function remember(value) { try { localStorage.setItem(key, value); } catch {} }
  function renderExample(kind) {
    const example = document.getElementById('walkthroughExample'); example.hidden = !kind;
    const label = '<p class="walkthrough-example-label">PRACTICE EXAMPLE · NO REAL RECORDS CHANGED</p>';
    if (kind === 'inventory') example.innerHTML = label + '<div class="walkthrough-table-scroll"><table><thead><tr><th>Item Name</th><th>Boxes</th><th>Weight</th><th>Price / kg</th><th>Value</th><th>Status</th></tr></thead><tbody><tr><td>KASIM</td><td>2</td><td>20 kg</td><td>₱250</td><td>₱5,000</td><td>In Stock</td></tr></tbody></table></div>';
    else if (kind === 'weight') example.innerHTML = label + '<p><strong>KASIM</strong> · ₱250/kg · 20 kg available</p><label for="walkthroughDemoWeight">Kilograms to sell</label><input id="walkthroughDemoWeight" type="number" min="0.01" max="20" step="any" value="2" /><p id="walkthroughDemoPrice">Price: ₱500.00</p><button type="button" data-tour-demo="add">Add to practice cart</button><p id="walkthroughDemoResult" role="status"></p>';
    else if (kind === 'cart') example.innerHTML = label + '<p><strong>Current Sale (example)</strong></p><p>KASIM · 2 kg × ₱250/kg</p><p><strong>Line price: ₱500.00</strong></p>';
    else example.replaceChildren();
  }
  document.getElementById('walkthroughExample').addEventListener('input', event => {
    if (event.target.id !== 'walkthroughDemoWeight') return;
    const weight = Number(event.target.value);
    document.getElementById('walkthroughDemoPrice').textContent = Number.isFinite(weight) && weight > 0 ? `Price: ₱${(weight * 250).toFixed(2)}` : 'Enter a positive weight.';
    document.getElementById('walkthroughDemoResult').textContent = '';
  });
  document.getElementById('walkthroughExample').addEventListener('click', event => {
    if (!event.target.closest('[data-tour-demo="add"]')) return;
    const weight = Number(document.getElementById('walkthroughDemoWeight').value);
    if (!Number.isFinite(weight) || weight <= 0 || weight > 20) { AppDialog.notify('For this practice product, enter a weight greater than 0 and no more than 20 kg.', 'warning'); return; }
    document.getElementById('walkthroughDemoResult').textContent = `Practice cart: KASIM — ${weight} kg × ₱250/kg = ₱${(weight * 250).toFixed(2)}. Your real cart is unchanged.`;
  });
  function viewTop() {
    const header = document.querySelector('#salesSystem header');
    return header.contains(target) ? 8 : Math.min(header.getBoundingClientRect().bottom + 12, innerHeight - 80);
  }
  function visibleTarget() {
    const rect = target.getBoundingClientRect();
    const bounds = { left: Math.max(8, rect.left - 6), right: Math.min(innerWidth - 8, rect.right + 6), top: Math.max(viewTop(), rect.top - 6), bottom: Math.min(innerHeight - 8, rect.bottom + 6) };
    // A table's offscreen columns are clipped by its own scroll container.
    for (let parent = target.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const css = getComputedStyle(parent), box = parent.getBoundingClientRect();
      if (/auto|scroll|hidden/.test(css.overflowX)) { bounds.left = Math.max(bounds.left, box.left); bounds.right = Math.min(bounds.right, box.right); }
      if (/auto|scroll|hidden/.test(css.overflowY)) { bounds.top = Math.max(bounds.top, box.top); bounds.bottom = Math.min(bounds.bottom, box.bottom); }
    }
    return bounds;
  }
  function position() {
    if (!dialog.open || !target) return;
    const { left, right, top, bottom } = visibleTarget();
    if (bottom <= top || right <= left) {
      spotlight.style.cssText = 'left:16px;top:16px;width:0;height:0;border:0';
    } else {
      spotlight.style.cssText = `left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px`;
    }
    // Anchor the guide beside the highlighted area whenever there is room.
    // Otherwise choose the corner that covers the least of the visible target.
    const width = card.offsetWidth, height = card.offsetHeight, gap = 16, margin = 16;
    const candidates = [
      { x: right + gap, y: clamp((top + bottom - height) / 2, margin, innerHeight - height - margin) },
      { x: left - width - gap, y: clamp((top + bottom - height) / 2, margin, innerHeight - height - margin) },
      { x: clamp(left, margin, innerWidth - width - margin), y: bottom + gap },
      { x: clamp(left, margin, innerWidth - width - margin), y: top - height - gap }
    ];
    let placement = candidates.find(p => p.x >= margin && p.y >= margin && p.x + width <= innerWidth - margin && p.y + height <= innerHeight - margin);
    if (!placement) {
      const corners = [
        { x: innerWidth - width - margin, y: innerHeight - height - margin },
        { x: margin, y: innerHeight - height - margin },
        { x: innerWidth - width - margin, y: margin }, { x: margin, y: margin }
      ];
      const overlap = p => Math.max(0, Math.min(right, p.x + width) - Math.max(left, p.x)) * Math.max(0, Math.min(bottom, p.y + height) - Math.max(top, p.y));
      placement = corners.sort((a, b) => overlap(a) - overlap(b))[0];
    }
    card.style.left = `${clamp(placement.x, margin, innerWidth - width - margin)}px`;
    card.style.top = `${clamp(placement.y, margin, innerHeight - height - margin)}px`;
  }
  function schedulePosition() { cancelAnimationFrame(positionFrame); positionFrame = requestAnimationFrame(position); }
  function scrollToPosition(element, x, y, version) {
    const isWindow = element === window;
    const fromX = isWindow ? scrollX : element.scrollLeft, fromY = isWindow ? scrollY : element.scrollTop;
    const distance = Math.hypot(x - fromX, y - fromY);
    if (distance < 2) return Promise.resolve();
    const duration = reducedMotion.matches ? 0 : Math.min(460, 260 + distance / 8);
    return new Promise(resolve => {
      const start = performance.now();
      function frame(now) {
        if (!dialog.open || version !== renderVersion) { resolve(); return; }
        const progress = duration ? Math.min(1, (now - start) / duration) : 1;
        const ease = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
        element.scrollTo({ left: fromX + (x - fromX) * ease, top: fromY + (y - fromY) * ease, behavior: 'instant' });
        position();
        if (progress < 1) requestAnimationFrame(frame); else resolve();
      }
      requestAnimationFrame(frame);
    });
  }
  async function revealTarget(version) {
    // Reveal hidden table columns or product-list entries without resetting their scroll positions.
    for (let parent = target.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (version !== renderVersion || !dialog.open) return;
      const css = getComputedStyle(parent), rect = target.getBoundingClientRect(), box = parent.getBoundingClientRect();
      let x = parent.scrollLeft, y = parent.scrollTop;
      if (/auto|scroll/.test(css.overflowX) && parent.scrollWidth > parent.clientWidth) {
        if (rect.left < box.left) x += rect.left - box.left;
        else if (rect.right > box.right) x += Math.min(rect.right - box.right, rect.left - box.left);
      }
      if (/auto|scroll/.test(css.overflowY) && parent.scrollHeight > parent.clientHeight) {
        if (rect.top < box.top) y += rect.top - box.top;
        else if (rect.bottom > box.bottom) y += Math.min(rect.bottom - box.bottom, rect.top - box.top);
      }
      await scrollToPosition(parent, clamp(x, 0, parent.scrollWidth - parent.clientWidth), clamp(y, 0, parent.scrollHeight - parent.clientHeight), version);
    }
    if (version !== renderVersion || !dialog.open) return;
    const rect = target.getBoundingClientRect(), safeTop = viewTop(), safeBottom = innerHeight - 16;
    const visibleHeight = Math.min(rect.bottom, safeBottom) - Math.max(rect.top, safeTop);
    const needed = Math.min(rect.height, Math.max(60, (safeBottom - safeTop) * .6));
    if (visibleHeight >= needed - 2) return;
    // Offscreen controls are centered within the normal usable viewport, never pinned to its top.
    const desiredTop = safeTop + Math.max(0, (safeBottom - safeTop - Math.min(rect.height, safeBottom - safeTop)) / 2);
    const y = clamp(scrollY + rect.top - desiredTop, 0, document.documentElement.scrollHeight - innerHeight);
    await scrollToPosition(window, scrollX, y, version);
  }
  async function render() {
    const version = ++renderVersion;
    dialog.setAttribute('data-moving', 'true');
    back.disabled = true; next.disabled = true; jump.disabled = true;
    const step = steps[index];
    if (activeTab !== step.tab) switchTab(step.tab);
    document.getElementById('walkthroughSection').textContent = step.section;
    document.getElementById('walkthroughTitle').textContent = step.title;
    document.getElementById('walkthroughIntro').textContent = step.intro;
    const list = document.getElementById('walkthroughInstructions'); list.replaceChildren();
    step.items.forEach(text => { const item = document.createElement('li'); item.textContent = text; list.append(item); });
    renderExample(step.example);
    const tip = document.getElementById('walkthroughTip'); tip.textContent = step.tip || ''; tip.hidden = !step.tip;
    document.getElementById('walkthroughCounter').textContent = `${index + 1} of ${steps.length}`;
    const progress = document.getElementById('walkthroughProgress'); progress.max = steps.length; progress.value = index + 1;
    jump.value = steps.findIndex(item => item.section === step.section);
    next.textContent = index === steps.length - 1 ? 'Finish' : index === 0 ? 'Let’s start' : 'Next';
    document.getElementById('walkthroughContent').scrollTop = 0;
    target = document.querySelector(step.target);
    if (!target || !target.getClientRects().length) target = document.querySelector(step.fallback || `#tab-${step.tab}`);
    position();
    if (target) await revealTarget(version);
    if (!dialog.open || version !== renderVersion) return;
    position(); dialog.removeAttribute('data-moving'); dialog.removeAttribute('data-opening');
    back.disabled = index === 0; next.disabled = false; jump.disabled = false;
    if (!reducedMotion.matches) document.getElementById('walkthroughContent').animate([{ opacity: .4, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 180, easing: 'ease-out' });
    document.getElementById('walkthroughTitle').focus({ preventScroll: true });
  }
  function start() {
    const system = document.getElementById('salesSystem');
    if (dialog.open || system.hidden || system.inert || document.querySelector('dialog[open]')) return false;
    origin = { tab: activeTab, x: scrollX, y: scrollY, focus: document.activeElement, scrolls: [...system.querySelectorAll('*')].filter(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight).map(el => ({ el, x: el.scrollLeft, y: el.scrollTop })) };
    index = 0; offered = true; remember('seen');
    document.documentElement.classList.add('walkthrough-open');
    dialog.setAttribute('data-opening', 'true');
    dialog.showModal(); render(); return true;
  }
  function stop(completed = false) {
    if (!dialog.open) return;
    renderVersion++;
    remember(completed ? 'completed' : 'skipped');
    dialog.close(); dialog.removeAttribute('data-moving'); dialog.removeAttribute('data-opening'); document.documentElement.classList.remove('walkthrough-open');
    cancelAnimationFrame(positionFrame);
    switchTab(origin.tab);
    origin.scrolls.forEach(({ el, x, y }) => { if (el.isConnected) el.scrollTo({ left: x, top: y, behavior: 'instant' }); });
    window.scrollTo({ left: origin.x, top: origin.y, behavior: 'instant' });
    if (origin.focus?.isConnected) origin.focus.focus({ preventScroll: true });
  }
  function offer() {
    let seen = offered;
    try { seen = seen || !!localStorage.getItem(key); } catch {}
    if (!seen) start();
  }
  document.getElementById('startWalkthrough').addEventListener('click', start);
  document.getElementById('walkthroughSkip').addEventListener('click', () => stop());
  back.addEventListener('click', () => { if (index > 0) { index--; render(); } });
  next.addEventListener('click', () => { if (index === steps.length - 1) stop(true); else { index++; render(); } });
  jump.addEventListener('change', () => { index = Number(jump.value); render(); });
  dialog.addEventListener('cancel', event => { event.preventDefault(); stop(); });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = [...card.querySelectorAll('button:not(:disabled), select, input, [tabindex="0"]')].filter(el => el.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  window.addEventListener('resize', schedulePosition);
  window.addEventListener('scroll', schedulePosition, true);
  return { start, offer };
})();
