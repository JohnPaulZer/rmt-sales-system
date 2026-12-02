'use strict';

/**
 * Ricky's Meat Shop application.
 * Sections: state, utilities, storage, shared UI, inventory, stock adjustments,
 * sales, transaction history, Excel import/export, and event bindings.
 * The HTML and custom styles live in sales.html and css/styles.css.
 * Keep this a classic script so the page also works when opened directly.
 */

// =========================================================================
// STATE & STORAGE KEYS
// =========================================================================
const STORAGE_KEY_INV = 'inv_sales_sys_inventory_v2';
const STORAGE_KEY_LOGS = 'inv_sales_sys_logs_v2';
const STORAGE_KEY_STATE = 'rmt_complete_state_v3';
let workbookArchives = [];

let inventory = [];
let logs = [];
let cart = []; // [{ id, itemId, name, kgsSold }]
let notifiedCartExcess = new Map();
let activeTab = 'inventory';
let loadedWorkbook = null;
let confirmCallback = null;

// Default sample items so the user can test immediately on first load
const SAMPLE_ITEMS = [
  { id: 'item_sample_1', name: 'Pork Belly (Liempo)', category: 'RMT Pork', stock: 12, kgs: 240, price: 285, basis: 'kgs', pricePerKg: 285, lowThreshold: 20, updatedAt: new Date().toISOString() },
  { id: 'item_sample_2', name: 'Pork Kasim', category: 'RMT Pork', stock: 10, kgs: 200, price: 260, basis: 'kgs', pricePerKg: 260, lowThreshold: 20, updatedAt: new Date().toISOString() },
  { id: 'item_sample_3', name: 'Chicken Leg Quarter', category: 'RMT Poultry', stock: 15, kgs: 180, price: 165, basis: 'kgs', pricePerKg: 165, lowThreshold: 15, updatedAt: new Date().toISOString() },
  { id: 'item_sample_4', name: 'Beef Brisket', category: 'RMT Beef', stock: 8, kgs: 160, price: 340, basis: 'kgs', pricePerKg: 340, lowThreshold: 15, updatedAt: new Date().toISOString() },
  { id: 'item_sample_5', name: 'Chicken Wings (10kg/box)', category: 'RMT Poultry', stock: 6, kgs: 60, price: 1950, basis: 'boxes', pricePerKg: 195, lowThreshold: 10, updatedAt: new Date().toISOString() },
];

// =========================================================================
// UTILITY FUNCTIONS
// =========================================================================

/** Rounds a number to 2 decimal places safely */
function round2(num) {
  const n = Number(num);
  if (!isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function roundQty(value) { return Number(Number(value).toFixed(10)); }

/** Formats a number as Philippine Peso currency */
function formatMoney(num) {
  if (num === null || num === undefined || num === '') return '\u2014';
  const n = round2(num);
  return '\u20B1' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Formats quantities cleanly */
function formatQty(num, decimals = 2) {
  if (num === null || num === undefined || num === '') return '\u2014';
  const n = Number(num);
  if (!isFinite(n)) return '0';
  return n.toLocaleString('en-PH', {
    minimumFractionDigits: decimals === 0 ? 0 : (Number.isInteger(n) ? 0 : decimals),
    maximumFractionDigits: Math.max(decimals, 10),
  });
}

/** Escapes HTML to prevent injection */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Generates a unique identifier */
function uid(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Calculates and returns the automatic per-kg selling rate for an item */
function getItemPricePerKg(item) {
  if (item.basis === 'kgs') return item.price;
  if (item.pricePerKg !== null && item.pricePerKg !== undefined) return item.pricePerKg;
  return item.kgs > 0 && item.stock > 0 ? item.price * item.stock / item.kgs : item.price;
}

/** Computes the valuation of remaining stock based on remaining kgs * price per kg */
function computeItemValue(item) {
  const ratePerKg = getItemPricePerKg(item);
  if (item.kgs == null || ratePerKg == null) return null;
  const kgs = Number(item.kgs) || 0;
  return round2(kgs * ratePerKg);
}

/** Determines stock status badge based on remaining kgs */
function getStockStatus(item) {
  if (item.kgs == null) return { code: 'unknown', label: 'Not specified', classes: 'bg-stone-100 text-stone-600' };
  const kgs = Number(item.kgs) || 0;
  const threshold = (item.lowThreshold !== undefined && item.lowThreshold !== null && !isNaN(Number(item.lowThreshold)))
    ? Number(item.lowThreshold)
    : 10;
  if (kgs <= 0) {
    return { code: 'out', label: 'Out of Kgs', classes: 'bg-rose-100 text-rose-700 border border-rose-200' };
  }
  if (kgs <= threshold) {
    return { code: 'low', label: 'Low Kgs', classes: 'bg-amber-100 text-amber-800 border border-amber-200' };
  }
  return { code: 'ok', label: 'In Stock', classes: 'bg-emerald-100 text-emerald-700 border border-emerald-200' };
}

// =========================================================================
// PERSISTENCE (WITH SAFE FALLBACK)
// =========================================================================

function saveState() {
  try {
    const state = JSON.parse(JSON.stringify({ inventory, logs, workbookArchives }));
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(state));
    LocalDatabase.save(state);
    return true;
  } catch (err) {
    showToast('Could not save data in this browser. Export a backup before closing; an import has not been applied.', 'error');
    return false;
  }
}

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_STATE);
    if (saved) {
      const state = JSON.parse(saved);
      inventory = state.inventory || []; logs = state.logs || []; workbookArchives = state.workbookArchives || [];
      return;
    }
    const rawInv = localStorage.getItem(STORAGE_KEY_INV);
    const rawLogs = localStorage.getItem(STORAGE_KEY_LOGS);
    if (rawInv) {
      const parsed = JSON.parse(rawInv);
      if (Array.isArray(parsed)) inventory = parsed;
    } else {
      // Initialize with sample items on very first run so preview is immediately interactive
      inventory = JSON.parse(JSON.stringify(SAMPLE_ITEMS));
    }
    if (rawLogs) {
      const parsedLogs = JSON.parse(rawLogs);
      if (Array.isArray(parsedLogs)) logs = parsedLogs;
    }
  } catch (err) {
    inventory = JSON.parse(JSON.stringify(SAMPLE_ITEMS));
    logs = [];
  }
}

// =========================================================================
// TOAST NOTIFICATIONS & CONFIRM MODAL
// =========================================================================

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const colors = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    warning: 'bg-amber-500 text-white',
    info: 'bg-stone-900 text-white',
  };
  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center justify-between gap-3 transition-all duration-200 ${colors[type] || colors.info}`;
  el.innerHTML = `<span>${escapeHtml(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

function openConfirmModal(title, message, onConfirm) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;
  confirmCallback = onConfirm;
  document.getElementById('confirmModal').classList.replace('hidden', 'flex');
}

function closeConfirmModal() {
  document.getElementById('confirmModal').classList.replace('flex', 'hidden');
  confirmCallback = null;
}

// =========================================================================
// TAB NAVIGATION
// =========================================================================

function switchTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
  });
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    btn.className = isActive
      ? 'tab-btn px-4 py-2.5 text-sm font-semibold rounded-t-xl border-b-2 border-brand-600 text-brand-700 bg-brand-50/50 transition whitespace-nowrap cursor-pointer flex items-center gap-1.5'
      : 'tab-btn px-4 py-2.5 text-sm font-semibold rounded-t-xl border-b-2 border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition whitespace-nowrap cursor-pointer flex items-center gap-1.5';
  });
  if (tabName === 'sales') renderPosProducts();
  if (tabName === 'logs') renderLogs();
}

// =========================================================================
// UI RENDERING: KPIs & INVENTORY TABLE
// =========================================================================

function renderKPIs() {
  let totalBoxes = 0;
  let totalKgs = 0;
  let totalVal = 0;
  let lowCount = 0;

  const category = document.getElementById('inventorySheetFilter').value;
  const visibleInventory = inventory.filter(item => !category || item.category === category);
  visibleInventory.forEach((item) => {
    const st = Number(item.stock) || 0;
    const kg = Number(item.kgs) || 0;
    totalBoxes += st;
    totalKgs += kg;
    totalVal += computeItemValue(item);
    const status = getStockStatus(item);
    if (status.code === 'low' || status.code === 'out') lowCount++;
  });

  const saleLogs = logs.filter((l) => l.type === 'sale');
  const totalSales = saleLogs.reduce((acc, l) => acc + (Number(l.amount) || 0), 0);

  document.getElementById('kpiItems').textContent = visibleInventory.length.toLocaleString();
  document.getElementById('kpiLowCount').textContent = `${lowCount} low stock`;
  document.getElementById('kpiBoxes').textContent = formatQty(totalBoxes, 2);
  document.getElementById('kpiKgs').textContent = `${formatQty(totalKgs, 2)} kg`;
  document.getElementById('kpiValue').textContent = formatMoney(totalVal);
  document.getElementById('kpiSales').textContent = formatMoney(totalSales);
  document.getElementById('kpiSalesCount').textContent = `${saleLogs.length} sale${saleLogs.length === 1 ? '' : 's'}`;

  // Update cart badge
  const badge = document.getElementById('cartBadge');
  if (cart.length > 0) {
    badge.textContent = cart.length;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

function renderInventoryTable() {
  const tbody = document.getElementById('inventoryTableBody');
  const query = (document.getElementById('inventorySearch').value || '').trim().toLowerCase();
  const filter = document.getElementById('inventoryFilter').value;

  const filtered = inventory.filter((item) => {
    const matchesQuery =
      !query ||
      item.name.toLowerCase().includes(query) ||
      (item.category || '').toLowerCase().includes(query);
    const status = getStockStatus(item);
    const matchesFilter = filter === 'all' || status.code === filter;
    const sheet = document.getElementById('inventorySheetFilter').value;
    return matchesQuery && matchesFilter && (!sheet || item.category === sheet);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="py-12 text-center text-stone-400">
          <p class="font-medium text-stone-600">No inventory items found.</p>
          <p class="text-xs mt-1">Add a product or import a file.</p>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const status = getStockStatus(item);
      const ratePerKg = getItemPricePerKg(item);
      const val = computeItemValue(item);
      const priceNote =
        item.basis === 'boxes'
          ? `<div class="text-xs text-stone-500">${formatMoney(item.price)} / box</div>`
          : '';

      return `
        <tr class="hover:bg-stone-50/80 transition">
          <td class="py-3.5 px-4">
            <div class="font-semibold text-stone-900">${escapeHtml(item.name)}</div>
            <div class="text-xs text-stone-500">${escapeHtml(item.category || 'Uncategorized')}</div>
          </td>
          <td class="py-3.5 px-4 text-right font-semibold text-brand-700 whitespace-nowrap">
            ${formatQty(item.stock, 2)} <span class="text-xs font-normal text-stone-500">boxes</span>
          </td>
          <td class="py-3.5 px-4 text-right font-bold text-accent-700 whitespace-nowrap">
            ${formatQty(item.kgs, 2)} <span class="text-xs font-normal text-stone-500">kg</span>
          </td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap">
            <div class="font-semibold text-stone-900">${formatMoney(ratePerKg)} <span class="text-xs font-normal text-stone-500">/ kg</span></div>
            ${priceNote}
          </td>
          <td class="py-3.5 px-4 text-right font-semibold text-stone-800 whitespace-nowrap">
            ${formatMoney(val)}
          </td>
          <td class="py-3.5 px-4 text-center whitespace-nowrap">
            <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${status.classes}">
              ${status.label}
            </span>
          </td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap">
            <div class="inline-flex items-center gap-1.5">
              <button
                type="button"
                data-action="adjust-stock" data-item-id="${escapeHtml(item.id)}" data-mode="add"
                class="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition cursor-pointer"
                title="Add boxes or kgs"
              >
                + Add
              </button>
              <button
                type="button"
                data-action="adjust-stock" data-item-id="${escapeHtml(item.id)}" data-mode="minus"
                class="px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition cursor-pointer"
                title="Deduct boxes or kgs"
              >
                - Minus
              </button>
              <button
                type="button"
                data-action="edit-item" data-item-id="${escapeHtml(item.id)}"
                class="px-2.5 py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition cursor-pointer"
              >
                Edit
              </button>
              <button
                type="button"
                data-action="delete-item" data-item-id="${escapeHtml(item.id)}"
                class="px-2.5 py-1.5 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition cursor-pointer"
              >
                Del
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

// =========================================================================
// ADD / EDIT / DELETE ITEM LOGIC
// =========================================================================

function updateFormLiveRate() {
  const selectedProduct = inventory.find(item => RmtExcel.productKey(item.name) === RmtExcel.productKey(document.getElementById('inputName').value));
  const hint = document.getElementById('stockAdditionHint');
  hint.textContent = selectedProduct && !document.getElementById('editItemId').value
    ? `Remaining ${formatQty(selectedProduct.kgs)} kg + new ${formatQty(Number(document.getElementById('inputKgs').value) || 0)} kg = ${formatQty(roundQty((selectedProduct.kgs || 0) + (Number(document.getElementById('inputKgs').value) || 0)))} kg total` : '';

  const stock = Number(document.getElementById('inputStock').value) || 0;
  const kgs = Number(document.getElementById('inputKgs').value) || 0;
  const price = Number(document.getElementById('inputPrice').value) || 0;
  const basis = document.getElementById('inputBasis').value;

  let ratePerKg = price;
  if (basis === 'boxes') {
    ratePerKg = kgs > 0 && stock > 0 ? round2((price * stock) / kgs) : 0;
  }
  document.getElementById('liveRateBadge').textContent = `Rate: ${formatMoney(ratePerKg)} / kg`;
}

function resetItemForm() {
  document.getElementById('itemForm').reset();
  document.getElementById('editItemId').value = '';
  document.getElementById('inputLowThreshold').value = '10';
  document.getElementById('formTitle').textContent = 'Add Product / Receive Stock';
  document.getElementById('btnSaveItem').textContent = '+ Add Item';
  document.getElementById('stockAdditionHint').textContent = '';
  updateFormLiveRate();
}

function startEditItem(id) {
  const item = inventory.find((i) => i.id === id);
  if (!item) return;

  document.getElementById('editItemId').value = item.id;
  fillProductDropdown();
  document.getElementById('inputName').value = item.name;
  document.getElementById('inputStock').value = item.stock;
  document.getElementById('inputKgs').value = item.kgs;
  document.getElementById('inputPrice').value = item.price;
  document.getElementById('inputBasis').value = item.basis || 'kgs';
  document.getElementById('inputCategory').value = item.category || '';
  document.getElementById('inputLowThreshold').value = item.lowThreshold ?? 10;

  document.getElementById('formTitle').textContent = `Editing: ${item.name}`;
  document.getElementById('btnSaveItem').textContent = 'Save Changes';
  updateFormLiveRate();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleItemFormSubmit(e) {
  e.preventDefault();
  const editId = document.getElementById('editItemId').value;
  const name = document.getElementById('inputName').value;
  const stock = document.getElementById('inputStock').value === '' ? null : Number(document.getElementById('inputStock').value);
  const kgs = document.getElementById('inputKgs').value === '' ? null : Number(document.getElementById('inputKgs').value);
  const price = document.getElementById('inputPrice').value === '' ? null : Number(document.getElementById('inputPrice').value);
  const basis = document.getElementById('inputBasis').value;
  const category = document.getElementById('inputCategory').value.trim() || 'General';
  const lowThreshold = Number(document.getElementById('inputLowThreshold').value || 10);

  if (!name) {
    showToast('Please enter an item name.', 'warning');
    return;
  }

  // Lock per-kg selling rate based on current input
  const existingProduct = inventory.find(item => RmtExcel.productKey(item.name) === RmtExcel.productKey(name));
  if (editId && existingProduct && existingProduct.id !== editId) {
    showToast('This product already exists. Add stock to it instead of creating another row.', 'warning'); return;
  }
  const pricePerKg =
    basis === 'kgs'
      ? price
      : kgs > 0 && stock > 0
        ? round2((price * stock) / kgs)
        : existingProduct?.basis === basis && existingProduct?.price === price ? existingProduct.pricePerKg : price;

  if (editId) {
    const idx = inventory.findIndex((i) => i.id === editId);
    if (idx !== -1) {
      inventory[idx] = {
        ...inventory[idx],
        name,
        stock,
        kgs,
        price,
        basis,
        pricePerKg,
        category,
        lowThreshold,
        updatedAt: new Date().toISOString(),
      };
      // Sync cart item name if in cart
      cart.forEach((c) => {
        if (c.itemId === editId) c.name = name;
      });
      showToast(`Updated "${name}".`, 'success');
    }
  } else {
    try {
      const result = RmtExcel.addStock(inventory, [{ name, stock, kgs, price, basis, pricePerKg, category, lowThreshold }]);
      if (!result.changes.length) { showToast('Enter the new stock weight or boxes to add.', 'warning'); return; }
      inventory = result.inventory;
      result.changes.forEach(change => logs.unshift({ ...change, id: uid('log'), type: 'add', timestamp: new Date().toISOString(), note: 'New stock received' }));
      showToast(existingProduct ? `Added stock to ${existingProduct.name}.` : `Added ${name}.`, 'success');
    } catch (err) { showToast(err.message, 'warning'); return; }
  }

  saveState();
  resetItemForm();
  refreshAllUI();
}

function confirmDeleteItem(id) {
  const item = inventory.find((i) => i.id === id);
  if (!item) return;
  openConfirmModal(
    'Delete Item',
    `Are you sure you want to remove "${item.name}" from your inventory?`,
    () => {
      inventory = inventory.filter((i) => i.id !== id);
      cart = cart.filter((c) => c.itemId !== id);
      saveState();
      refreshAllUI();
      showToast(`Deleted "${item.name}".`, 'info');
    }
  );
}

// =========================================================================
// QUICK STOCK ADJUSTMENT MODAL (+ ADD / - MINUS)
// =========================================================================

function openAdjustModal(id, mode) {
  const item = inventory.find((i) => i.id === id);
  if (!item) return;

  document.getElementById('adjustItemId').value = item.id;
  document.getElementById('adjustMode').value = mode;
  document.getElementById('adjustItemName').textContent = item.name;
  document.getElementById('adjustCurrBoxes').textContent = formatQty(item.stock, 2);
  document.getElementById('adjustCurrKgs').textContent = `${formatQty(item.kgs, 2)} kg`;
  document.getElementById('adjustDeltaBoxes').value = '0';
  document.getElementById('adjustDeltaKgs').value = '0';
  document.getElementById('adjustReason').value = '';

  const titleEl = document.getElementById('adjustModalTitle');
  const btnEl = document.getElementById('adjustSubmitBtn');
  if (mode === 'add') {
    titleEl.textContent = '+ Add Stock / Weight';
    btnEl.textContent = '+ Confirm Addition';
    btnEl.className = 'px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm cursor-pointer';
  } else {
    titleEl.textContent = '- Minus Stock / Weight';
    btnEl.textContent = '- Confirm Deduction';
    btnEl.className = 'px-5 py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-sm cursor-pointer';
  }

  updateAdjustPreview();
  document.getElementById('adjustModal').classList.replace('hidden', 'flex');
}

function closeAdjustModal() {
  document.getElementById('adjustModal').classList.replace('flex', 'hidden');
}

function updateAdjustPreview() {
  const id = document.getElementById('adjustItemId').value;
  const mode = document.getElementById('adjustMode').value;
  const item = inventory.find((i) => i.id === id);
  if (!item) return;

  const dBoxes = Math.max(0, Number(document.getElementById('adjustDeltaBoxes').value) || 0);
  const dKgs = Math.max(0, Number(document.getElementById('adjustDeltaKgs').value) || 0);
  const sign = mode === 'add' ? 1 : -1;

  const nextBoxes = roundQty(Math.max(0, (Number(item.stock) || 0) + sign * dBoxes));
  const nextKgs = roundQty(Math.max(0, (Number(item.kgs) || 0) + sign * dKgs));
  document.getElementById('adjustPreviewText').textContent = `${formatQty(nextBoxes, 2)} boxes \u2022 ${formatQty(nextKgs, 2)} kg`;
}

function handleAdjustSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('adjustItemId').value;
  const mode = document.getElementById('adjustMode').value;
  const item = inventory.find((i) => i.id === id);
  if (!item) return;

  const dBoxes = roundQty(Math.max(0, Number(document.getElementById('adjustDeltaBoxes').value) || 0));
  const dKgs = roundQty(Math.max(0, Number(document.getElementById('adjustDeltaKgs').value) || 0));
  const reason = document.getElementById('adjustReason').value.trim() || (mode === 'add' ? 'Stock Addition' : 'Stock Deduction');

  if (dBoxes === 0 && dKgs === 0) {
    showToast('Enter boxes or kgs greater than 0.', 'warning');
    return;
  }

  if (mode === 'minus') {
    if (dBoxes > item.stock) {
      showToast(`Cannot minus ${dBoxes} boxes (only ${formatQty(item.stock, 2)} available).`, 'error');
      return;
    }
    if (dKgs > item.kgs) {
      showToast(`Cannot minus ${dKgs} kg (only ${formatQty(item.kgs, 2)} kg available).`, 'error');
      return;
    }
  }

  const sign = mode === 'add' ? 1 : -1;
  item.stock = roundQty(item.stock + sign * dBoxes);
  item.kgs = roundQty(item.kgs + sign * dKgs);
  item.updatedAt = new Date().toISOString();

  logs.unshift({
    id: uid('log'),
    timestamp: new Date().toISOString(),
    type: mode, // 'add' or 'minus'
    itemId: item.id,
    itemName: item.name,
    deltaBoxes: roundQty(sign * dBoxes),
    deltaKgs: roundQty(sign * dKgs),
    note: reason,
    amount: 0,
  });

  saveState();
  closeAdjustModal();
  refreshAllUI();
  showToast(
    `${mode === 'add' ? 'Added to' : 'Deducted from'} "${item.name}" (${sign > 0 ? '+' : '-'}${formatQty(dBoxes, 2)} boxes, ${sign > 0 ? '+' : '-'}${formatQty(dKgs, 2)} kg).`,
    'success'
  );
}

// =========================================================================
// SALES COMPUTATION (POS) — AUTO KG PRICING, ONLY DEDUCTS TOTAL KGS
// =========================================================================

/** Groups repeated entries by product while preserving each entry's rounded price. */
function getCartProductTotals() {
  const totals = new Map();
  cart.forEach((line) => {
    const item = inventory.find((i) => i.id === line.itemId);
    if (!item) return;
    if (!totals.has(item.id)) {
      totals.set(item.id, { item, kgsSold: 0, lineTotal: 0, entryCount: 0, ratePerKg: getItemPricePerKg(item) });
    }
    const total = totals.get(item.id);
    const kgsSold = roundQty(Math.max(0, Number(line.kgsSold) || 0));
    total.kgsSold = roundQty(total.kgsSold + kgsSold);
    total.lineTotal = round2(total.lineTotal + round2(kgsSold * total.ratePerKg));
    total.entryCount++;
  });
  return totals;
}

function getStockExcessMessage(item, kgsSold) {
  return `${item.name} exceeds available stock: ${formatQty(kgsSold, 2)} kg total / ${formatQty(item.kgs, 2)} kg available (${formatQty(roundQty(kgsSold - item.kgs), 2)} kg over).`;
}

function getCartStockIssues(totals = getCartProductTotals()) {
  return [...totals.values()].filter(({ item, kgsSold }) => roundQty(kgsSold - item.kgs) > 0);
}

function updateCartStockWarnings(totals) {
  const issues = getCartStockIssues(totals);
  const warningEl = document.getElementById('posStockWarnings');
  warningEl.innerHTML = issues.length
    ? '<p class="font-bold">Stock exceeded. Reduce the weight to continue.</p>' +
      issues.map(({ item, kgsSold }) => `<p>${escapeHtml(getStockExcessMessage(item, kgsSold))}</p>`).join('')
    : '';
  warningEl.classList.toggle('hidden', issues.length === 0);

  const nextExcess = new Map();
  issues.forEach(({ item, kgsSold }) => {
    const excess = roundQty(kgsSold - item.kgs);
    if (excess > (notifiedCartExcess.get(item.id) || 0)) {
      showToast(getStockExcessMessage(item, kgsSold), 'warning');
    }
    nextExcess.set(item.id, excess);
  });
  notifiedCartExcess = nextExcess;
}

function renderPosProducts() {
  const grid = document.getElementById('posProductGrid');
  const query = (document.getElementById('posSearch').value || '').trim().toLowerCase();
  const productTotals = getCartProductTotals();

  const filtered = inventory.filter((item) => {
    const sheet = document.getElementById('posSheetFilter').value;
    return (!sheet || item.category === sheet) && (
      !query ||
      item.name.toLowerCase().includes(query) ||
      (item.category || '').toLowerCase().includes(query)
    );
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="col-span-full py-10 text-center text-sm text-stone-400">No items match your search.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((item) => {
      const ratePerKg = getItemPricePerKg(item);
      const outOfKgs = (Number(item.kgs) || 0) <= 0 || ratePerKg == null;
      const inCart = productTotals.get(item.id);

      return `
        <div
          ${outOfKgs ? '' : 'data-action="open-sale-kg"'} data-item-id="${escapeHtml(item.id)}"
          class="border rounded-2xl p-3.5 flex flex-col justify-between gap-3 transition ${
            outOfKgs
              ? 'border-stone-200 bg-stone-50/70 opacity-75 cursor-not-allowed'
              : inCart
                ? 'border-brand-400 bg-brand-50/40 hover:shadow-md cursor-pointer'
                : 'border-stone-200 bg-white hover:border-brand-400 hover:shadow-md cursor-pointer'
          }"
        >
          <div>
            <div class="flex items-start justify-between gap-2">
              <h3 class="font-bold text-stone-900 text-sm leading-snug">${escapeHtml(item.name)}</h3>
              <span class="text-xs font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-lg whitespace-nowrap">
                ${formatMoney(ratePerKg)}/kg
              </span>
            </div>
            <p class="text-xs text-stone-500 mt-1">${escapeHtml(item.category || '')}</p>
            <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span class="text-stone-500">Boxes: <strong class="text-stone-700">${formatQty(item.stock, 2)}</strong></span>
              <span class="${outOfKgs ? 'text-rose-600 font-bold' : 'text-accent-700 font-semibold'}">
                Available: ${formatQty(item.kgs, 2)} kg
              </span>
            </div>
          </div>
          <button
            type="button"
            data-action="open-sale-kg" data-item-id="${escapeHtml(item.id)}"
            ${outOfKgs ? 'disabled' : ''}
            class="w-full py-2 px-3 text-xs font-semibold rounded-xl transition ${
              outOfKgs
                ? 'bg-stone-100 text-stone-400 cursor-not-allowed'
                : inCart
                  ? 'bg-brand-600 hover:bg-brand-700 text-white cursor-pointer'
                  : 'bg-stone-900 hover:bg-brand-600 text-white cursor-pointer'
            }"
          >
            ${outOfKgs ? 'Out of stock' : inCart ? `Add more · ${formatQty(inCart.kgsSold, 2)} kg in cart` : 'Add weight'}
          </button>
        </div>
      `;
    })
    .join('');
}

/** Opens the weight input popup when clicking a product in POS */
function openSaleKgModal(itemId) {
  const item = inventory.find((i) => i.id === itemId);
  if (!item) return;
  if ((Number(item.kgs) || 0) <= 0) {
    showToast(`"${item.name}" has 0 kg remaining.`, 'error');
    return;
  }

  const ratePerKg = getItemPricePerKg(item);

  document.getElementById('saleKgItemId').value = item.id;
  document.getElementById('saleKgItemName').textContent = item.name;
  document.getElementById('saleKgItemMeta').textContent = `Rate: ${formatMoney(ratePerKg)} / kg${item.category ? ' \u2022 ' + item.category : ''}`;
  document.getElementById('saleKgAvailable').textContent = `${formatQty(item.kgs, 2)} kg`;
  document.getElementById('saleKgBoxes').textContent = `${formatQty(item.stock, 2)} boxes`;

  const input = document.getElementById('saleKgInput');
  input.value = '';

  document.getElementById('saleKgSubmitBtn').textContent = 'Add to Sale';
  document.getElementById('saleKgModal').classList.replace('hidden', 'flex');

  updateSaleKgPreview();
  // Auto-focus and select input so user can type weight immediately and press Enter
  setTimeout(() => {
    input.focus();
    input.select();
  }, 30);
}

function closeSaleKgModal() {
  document.getElementById('saleKgModal').classList.replace('flex', 'hidden');
}

function adjustSaleKgInput(delta) {
  const itemId = document.getElementById('saleKgItemId').value;
  const item = inventory.find((i) => i.id === itemId);
  if (!item) return;
  const input = document.getElementById('saleKgInput');
  const curr = Math.max(0, Number(input.value) || 0);
  const next = roundQty(Math.max(0, curr + delta));
  input.value = String(next);
  updateSaleKgPreview();
  input.focus();
}

function setSaleKgMax() {
  const itemId = document.getElementById('saleKgItemId').value;
  const item = inventory.find((i) => i.id === itemId);
  if (!item) return;
  const input = document.getElementById('saleKgInput');
  const inCartKgs = getCartProductTotals().get(itemId)?.kgsSold || 0;
  input.value = String(roundQty(Math.max(0, item.kgs - inCartKgs)));
  updateSaleKgPreview();
  input.focus();
}

function clearSaleKgInput() {
  const input = document.getElementById('saleKgInput');
  input.value = '';
  updateSaleKgPreview();
  input.focus();
}

function updateSaleKgPreview() {
  const itemId = document.getElementById('saleKgItemId').value;
  const item = inventory.find((i) => i.id === itemId);
  if (!item) return;

  const kgsVal = roundQty(Math.max(0, Number(document.getElementById('saleKgInput').value) || 0));
  const ratePerKg = getItemPricePerKg(item);
  const computedPrice = round2(kgsVal * ratePerKg);
  const inCartKgs = getCartProductTotals().get(itemId)?.kgsSold || 0;
  const combinedKgs = roundQty(inCartKgs + kgsVal);
  const remaining = roundQty(item.kgs - combinedKgs);

  document.getElementById('saleKgComputedPrice').textContent = formatMoney(computedPrice);
  const remEl = document.getElementById('saleKgRemainingPreview');
  if (remaining < 0) {
    remEl.textContent = getStockExcessMessage(item, combinedKgs);
    remEl.className = 'text-xs font-semibold text-rose-600 text-right';
  } else {
    remEl.textContent = `${formatQty(combinedKgs, 2)} kg total · ${formatQty(remaining, 2)} kg left`;
    remEl.className = 'text-xs text-stone-600 text-right';
  }
}

function handleSaleKgSubmit(e) {
  e.preventDefault();
  const itemId = document.getElementById('saleKgItemId').value;
  const item = inventory.find((i) => i.id === itemId);
  if (!item) return;

  const kgsVal = roundQty(Number(document.getElementById('saleKgInput').value) || 0);
  if (kgsVal <= 0) {
    showToast('Please enter a weight greater than 0 kg.', 'warning');
    return;
  }

  cart.push({
    id: uid('cart'),
    itemId: item.id,
    name: item.name,
    kgsSold: kgsVal,
  });

  closeSaleKgModal();
  renderPosProducts();
  renderCart();
  renderKPIs();
  if (!getCartStockIssues().some(({ item: exceededItem }) => exceededItem.id === itemId)) {
    showToast(`Added ${formatQty(kgsVal, 2)} kg of "${item.name}" to sale.`, 'success');
  }
}

function addToCart(itemId) {
  openSaleKgModal(itemId);
}

function updateCartKgs(lineId, value) {
  const line = cart.find((c) => c.id === lineId);
  const item = inventory.find((i) => i.id === line?.itemId);
  if (!line || !item) return;

  const parsed = Number(value);
  line.kgsSold = isNaN(parsed) || parsed < 0 ? 0 : roundQty(parsed);
  updateCartTotalsOnly(line.itemId);
  renderPosProducts();
}

function stepCartKgs(lineId, delta) {
  const line = cart.find((c) => c.id === lineId);
  const item = inventory.find((i) => i.id === line?.itemId);
  if (!line || !item) return;

  let next = roundQty((Number(line.kgsSold) || 0) + delta);
  if (next < 0) next = 0;
  line.kgsSold = next;
  renderCart();
  renderPosProducts();
}

function removeFromCart(lineId) {
  cart = cart.filter((c) => c.id !== lineId);
  renderCart();
  renderPosProducts();
  renderKPIs();
}

function clearCart() {
  cart = [];
  document.getElementById('posDiscount').value = '0';
  document.getElementById('posExtra').value = '0';
  renderCart();
  renderPosProducts();
  renderKPIs();
}

/** Updates live line total & cart summary without rebuilding input elements (keeps cursor focus smooth) */
function updateCartTotalsOnly(changedItemId = null) {
  let subtotal = 0;
  let totalKgsSold = 0;
  const productTotals = getCartProductTotals();

  cart.forEach((line) => {
    const item = inventory.find((i) => i.id === line.itemId);
    if (!item) return;
    const ratePerKg = getItemPricePerKg(item);
    const lineTotal = round2((Number(line.kgsSold) || 0) * ratePerKg);
    subtotal += lineTotal;
    totalKgsSold += Number(line.kgsSold) || 0;

    if (!changedItemId || changedItemId === line.itemId) {
      const linePriceEl = document.getElementById(`cart-price-${line.id}`);
      const lineRemEl = document.getElementById(`cart-rem-${line.id}`);
      if (linePriceEl) linePriceEl.textContent = formatMoney(lineTotal);
      if (lineRemEl) {
        const combinedKgs = productTotals.get(item.id).kgsSold;
        const rem = roundQty(item.kgs - combinedKgs);
        lineRemEl.textContent = rem < 0
          ? getStockExcessMessage(item, combinedKgs)
          : `${formatQty(combinedKgs, 2)} kg total · ${formatQty(rem, 2)} kg left`;
        lineRemEl.className = rem < 0 ? 'text-xs font-semibold text-rose-600 mt-1.5' : 'text-xs text-stone-500 mt-1.5';
      }
    }
  });

  subtotal = round2(subtotal);
  const discountEl = document.getElementById('posDiscount');
  const extraEl = document.getElementById('posExtra');
  const totalKgsEl = document.getElementById('posTotalKgs');
  const netTotalEl = document.getElementById('posNetTotal');

  const discount = round2(Math.max(0, Number(discountEl?.value) || 0));
  const extra = round2(Math.max(0, Number(extraEl?.value) || 0));
  const netTotal = round2(Math.max(0, subtotal - discount + extra));

  if (totalKgsEl) totalKgsEl.textContent = formatQty(totalKgsSold, 2);
  if (netTotalEl) netTotalEl.textContent = formatMoney(netTotal);
  updateCartStockWarnings(productTotals);
}

function renderCart() {
  const container = document.getElementById('posCartList');

  if (cart.length === 0) {
    container.innerHTML = `
      <div class="py-8 text-center border border-dashed border-stone-200 rounded-2xl text-stone-400 text-xs">
        Choose a product to start.
      </div>
    `;
    updateCartTotalsOnly();
    return;
  }

  container.innerHTML = cart
    .map((line) => {
      const item = inventory.find((i) => i.id === line.itemId);
      if (!item) return '';
      const ratePerKg = getItemPricePerKg(item);
      const lineTotal = round2((Number(line.kgsSold) || 0) * ratePerKg);

      return `
        <div class="p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="text-sm font-bold text-stone-900">${escapeHtml(item.name)}</p>
              <p class="text-xs text-stone-500">Rate: <strong class="text-brand-700">${formatMoney(ratePerKg)} / kg</strong></p>
            </div>
            <button
              type="button"
              data-action="remove-cart-line" data-line-id="${escapeHtml(line.id)}"
              class="text-stone-400 hover:text-rose-600 p-1 rounded-lg cursor-pointer"
              title="Remove item"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1">
              <button
                type="button"
                data-action="step-cart-weight" data-line-id="${escapeHtml(line.id)}" data-delta="-0.5"
                class="w-10 h-10 rounded-lg bg-white border border-stone-300 hover:bg-stone-100 font-bold text-stone-700 cursor-pointer"
              >-</button>
              <div class="relative">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value="${line.kgsSold}"
                  data-action="cart-weight" data-line-id="${escapeHtml(line.id)}"
                  class="w-28 pl-2.5 pr-7 py-1.5 text-sm font-bold text-center rounded-lg border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                <span class="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-400">kg</span>
              </div>
              <button
                type="button"
                data-action="step-cart-weight" data-line-id="${escapeHtml(line.id)}" data-delta="0.5"
                class="w-10 h-10 rounded-lg bg-white border border-stone-300 hover:bg-stone-100 font-bold text-stone-700 cursor-pointer"
              >+</button>
            </div>

            <div class="text-right ml-auto">
              <p id="cart-price-${line.id}" class="text-base font-extrabold text-brand-700">${formatMoney(lineTotal)}</p>
            </div>
          </div>

          <p id="cart-rem-${line.id}" class="text-xs text-stone-500 mt-1.5"></p>
        </div>
      `;
    })
    .join('');

  updateCartTotalsOnly();
}

function completeSale() {
  if (cart.length === 0) {
    showToast('Add at least one item to compute a sale.', 'warning');
    return;
  }

  // Validate every entry before checking combined product weights.
  for (const line of cart) {
    const inv = inventory.find((i) => i.id === line.itemId);
    if (!inv) {
      showToast(`"${line.name}" is no longer in inventory. Clear the cart and select your items again.`, 'error');
      return;
    }
    if ((Number(line.kgsSold) || 0) <= 0) {
      showToast(`Enter Kgs Sold greater than 0 for "${line.name}".`, 'warning');
      return;
    }
  }

  const productTotals = getCartProductTotals();
  const stockIssues = getCartStockIssues(productTotals);
  if (stockIssues.length > 0) {
    updateCartTotalsOnly();
    showToast(stockIssues.map(({ item, kgsSold }) => getStockExcessMessage(item, kgsSold)).join(' '), 'error');
    return;
  }

  const soldLines = [];
  let subtotal = 0;
  let totalKgs = 0;

  // Deduct each product's combined kgs once, keeping boxes and captured rates unchanged.
  productTotals.forEach(({ item: inv, kgsSold, ratePerKg, lineTotal, entryCount }) => {
    inv.kgs = roundQty(Math.max(0, inv.kgs - kgsSold));
    inv.updatedAt = new Date().toISOString();

    subtotal += lineTotal;
    totalKgs += kgsSold;
    soldLines.push({
      itemId: inv.id,
      name: inv.name,
      kgsSold,
      ratePerKg,
      lineTotal,
      entryCount,
      remainingKgs: inv.kgs,
      boxes: inv.stock,
    });
  });

  subtotal = round2(subtotal);
  const discount = round2(Math.max(0, Number(document.getElementById('posDiscount').value) || 0));
  const extra = round2(Math.max(0, Number(document.getElementById('posExtra').value) || 0));
  const netTotal = round2(Math.max(0, subtotal - discount + extra));
  const now = new Date();

  const saleLog = {
    id: uid('sale'),
    timestamp: now.toISOString(),
    type: 'sale',
    items: soldLines,
    totalKgs: roundQty(totalKgs),
    discount,
    extra,
    amount: netTotal,
  };
  logs.unshift(saleLog);

  // Build formatted receipt text
  const linesText = soldLines
    .map((l) => {
      const priceText = l.entryCount > 1
        ? `${formatQty(l.kgsSold, 2)} kg total (${l.entryCount} entries) at ${formatMoney(l.ratePerKg)}/kg\n  Sum of entry prices: ${formatMoney(l.lineTotal)}`
        : `${formatQty(l.kgsSold, 2)} kg x ${formatMoney(l.ratePerKg)}/kg = ${formatMoney(l.lineTotal)}`;
      return `${l.name}\n  ${priceText}\n  (Rem: ${formatQty(l.remainingKgs, 2)} kg | Boxes: ${formatQty(l.boxes, 2)})`;
    })
    .join('\n');

  const receipt = [
    '========================================',
    '          SALES RECEIPT SUMMARY         ',
    '========================================',
    `Date:   ${now.toLocaleString()}`,
    `Ref ID: ${saleLog.id.slice(-8).toUpperCase()}`,
    '----------------------------------------',
    linesText,
    '----------------------------------------',
    `Total Weight:   ${formatQty(totalKgs, 2)} kg`,
    discount > 0 ? `Minus/Discount: -${formatMoney(discount)}` : null,
    extra > 0 ? `Add/Charge:     +${formatMoney(extra)}` : null,
    `NET TOTAL:      ${formatMoney(netTotal)}`,
    '========================================',
  ]
    .filter(Boolean)
    .join('\n');

  document.getElementById('receiptContent').textContent = receipt;
  document.getElementById('receiptModal').classList.replace('hidden', 'flex');

  saveState();
  clearCart();
  refreshAllUI();
  showToast(`Sale recorded! Deducted ${formatQty(totalKgs, 2)} kg from inventory.`, 'success');
}

function closeReceiptModal() {
  document.getElementById('receiptModal').classList.replace('flex', 'hidden');
}

function copyReceiptToClipboard() {
  const text = document.getElementById('receiptContent').textContent;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
    showToast('Receipt copied to clipboard!', 'success');
  } catch (err) {
    showToast('Unable to copy automatically. Select and copy manually.', 'warning');
  }
  document.body.removeChild(textarea);
}

// =========================================================================
// AUDIT LOGS & UNDO
// =========================================================================

function renderLogs() {
  const tbody = document.getElementById('logsTableBody');
  const filter = document.getElementById('logFilter').value;

  const filtered = logs.filter((l) => filter === 'all' || l.type === filter);

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="py-12 text-center text-stone-400">
          No transactions recorded yet.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((log) => {
      if (log.excelRecord) {
        return `<tr>${RmtExcel.logRows([log]).map(row => ['Date & Time', 'Type', 'Details', 'Kgs Change', 'Amount (PHP)'].map(key => `<td class="py-3 px-4">${escapeHtml(row[key] ?? '')}</td>`).join('')).join('')}<td class="py-3 px-4 text-xs text-stone-500">Imported record</td></tr>`;
      }
      const dt = new Date(log.timestamp).toLocaleString();
      let badge = '';
      let details = '';
      let qtyChange = '';
      let amountText = '\u2014';

      if (log.type === 'sale') {
        badge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-100 text-brand-700">Sale</span>';
        const itemSummary = (log.items || [])
          .map((it) => `${escapeHtml(it.name)} (${formatQty(it.kgsSold, 2)} kg)`)
          .join(', ');
        details = `<div class="font-semibold text-stone-900">${escapeHtml(log.customer || 'Sales Transaction')}</div><div class="text-xs text-stone-500">${itemSummary}</div>`;
        qtyChange = `<span class="font-semibold text-rose-600">-${formatQty(log.totalKgs, 2)} kg</span><div class="text-xs text-stone-400">Boxes unchanged</div>`;
        amountText = `<span class="font-bold text-emerald-700">${formatMoney(log.amount)}</span>`;
      } else if (log.type === 'add') {
        badge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">+ Add</span>';
        details = `<div class="font-semibold text-stone-900">${escapeHtml(log.itemName)}</div><div class="text-xs text-stone-500">${escapeHtml(log.note || '')}</div>`;
        qtyChange = `<span class="font-semibold text-emerald-700">+${formatQty(log.deltaBoxes, 2)} boxes, +${formatQty(log.deltaKgs, 2)} kg</span>`;
      } else {
        badge = '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">- Minus</span>';
        details = `<div class="font-semibold text-stone-900">${escapeHtml(log.itemName)}</div><div class="text-xs text-stone-500">${escapeHtml(log.note || '')}</div>`;
        qtyChange = `<span class="font-semibold text-rose-600">${formatQty(log.deltaBoxes, 2)} boxes, ${formatQty(log.deltaKgs, 2)} kg</span>`;
      }

      return `
        <tr class="hover:bg-stone-50/70">
          <td class="py-3.5 px-4 text-xs text-stone-500 whitespace-nowrap">${escapeHtml(dt)}</td>
          <td class="py-3.5 px-4 whitespace-nowrap">${badge}</td>
          <td class="py-3.5 px-4">${details}</td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap text-xs">${qtyChange}</td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap">${amountText}</td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap">
            <button
              type="button"
              data-action="undo-log" data-log-id="${escapeHtml(log.id)}"
              class="px-2.5 py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-rose-50 hover:text-rose-700 rounded-lg transition cursor-pointer"
            >
              Undo
            </button>
          </td>
        </tr>
      `;
    })
    .join('');
}

function confirmUndoLog(logId) {
  const log = logs.find((l) => l.id === logId);
  if (!log || log.readOnly) return;

  openConfirmModal(
    'Undo Transaction',
    'Reversing this transaction will restore the previous Boxes and Kgs balances. Continue?',
    () => {
      if (log.type === 'sale') {
        (log.items || []).forEach((sold) => {
          const inv = inventory.find((i) => i.id === sold.itemId);
          if (inv) {
            inv.kgs = roundQty(inv.kgs + (Number(sold.kgsSold) || 0));
            inv.updatedAt = new Date().toISOString();
          }
        });
      } else {
        const inv = inventory.find((i) => i.id === log.itemId);
        if (inv) {
          inv.stock = roundQty(Math.max(0, inv.stock - (Number(log.deltaBoxes) || 0)));
          inv.kgs = roundQty(Math.max(0, inv.kgs - (Number(log.deltaKgs) || 0)));
          inv.updatedAt = new Date().toISOString();
        }
      }
      logs = logs.filter((l) => l.id !== logId);
      saveState();
      refreshAllUI();
      showToast('Transaction undone and balances restored.', 'info');
    }
  );
}

// =========================================================================
// MASTER REFRESH & EVENT BINDINGS
// =========================================================================

function refreshAllUI() {
  fillProductDropdown();
  fillSheetFilters();
  renderKPIs();
  renderInventoryTable();
  renderPosProducts();
  renderCart();
  renderLogs();
}

/** Bind data-action controls once, including rows created by render functions. */
function bindActionEvents() {
  const clickActions = {
    'close-adjust': closeAdjustModal,
    'close-receipt': closeReceiptModal,
    'close-sale-kg': closeSaleKgModal,
    'increase-weight': (data) => adjustSaleKgInput(Number(data.delta)),
    'max-weight': setSaleKgMax,
    'clear-weight': clearSaleKgInput,
    'adjust-stock': (data) => openAdjustModal(data.itemId, data.mode),
    'edit-item': (data) => startEditItem(data.itemId),
    'delete-item': (data) => confirmDeleteItem(data.itemId),
    'open-sale-kg': (data) => openSaleKgModal(data.itemId),
    'remove-cart-line': (data) => removeFromCart(data.lineId),
    'step-cart-weight': (data) => stepCartKgs(data.lineId, Number(data.delta)),
    'undo-log': (data) => confirmUndoLog(data.logId),
  };

  document.addEventListener('click', (event) => {
    const control = event.target.closest('[data-action]');
    if (!control || control.disabled) return;
    const action = clickActions[control.dataset.action];
    if (typeof action === 'function') action(control.dataset);
  });

  document.addEventListener('input', (event) => {
    const input = event.target;
    if (input.matches('[data-action="cart-weight"]')) {
      updateCartKgs(input.dataset.lineId, input.value);
    }
  });
}

function bindEvents() {
  bindActionEvents();
  // Tab switching
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Item form
  document.getElementById('itemForm').addEventListener('submit', handleItemFormSubmit);
  document.getElementById('btnResetForm').addEventListener('click', resetItemForm);
  document.getElementById('inputName').addEventListener('change', () => {
    if (document.getElementById('editItemId').value) return;
    const selected = document.getElementById('inputName').value;
    const existing = inventory.find(p => RmtExcel.productKey(p.name) === RmtExcel.productKey(selected));
    const product = existing || PRODUCT_CATALOG.find(p => p.name === selected);
    document.getElementById('inputCategory').value = product?.category || '';
    document.getElementById('inputStock').value = '';
    document.getElementById('inputKgs').value = '';
    document.getElementById('inputPrice').value = existing?.price ?? '';
    document.getElementById('inputBasis').value = existing?.basis || 'kgs';
    document.getElementById('inputLowThreshold').value = existing?.lowThreshold ?? 10;
    document.getElementById('formTitle').textContent = existing ? `Receive Stock: ${existing.name}` : 'Add Product';
    document.getElementById('btnSaveItem').textContent = existing ? '+ Add Stock' : '+ Add Item';
    updateFormLiveRate();
  });
  document.getElementById('inventorySheetFilter').addEventListener('change', () => { renderInventoryTable(); renderKPIs(); });
  document.getElementById('posSheetFilter').addEventListener('change', renderPosProducts);
  document.getElementById('savedWorkbookSelector').addEventListener('change', viewSavedWorkbook);
  document.getElementById('btnDownloadOriginal').addEventListener('click', downloadOriginalWorkbook);
  ['inputStock', 'inputKgs', 'inputPrice', 'inputBasis'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateFormLiveRate);
    document.getElementById(id).addEventListener('change', updateFormLiveRate);
  });

  // Inventory search & filter
  document.getElementById('inventorySearch').addEventListener('input', renderInventoryTable);
  document.getElementById('inventoryFilter').addEventListener('change', renderInventoryTable);

  // Sample data & clear all
  document.getElementById('btnLoadSample').addEventListener('click', () => {
    openConfirmModal(
      'Load Sample Data',
      'This will replace your current inventory with sample items for testing. Continue?',
      () => {
        inventory = JSON.parse(JSON.stringify(SAMPLE_ITEMS));
        cart = [];
        saveState();
        refreshAllUI();
        showToast('Sample inventory loaded.', 'success');
      }
    );
  });

  document.getElementById('btnClearAllInventory').addEventListener('click', () => {
    openConfirmModal(
      'Clear All Data',
      'This will permanently clear all inventory items, cart items, sales logs, and saved workbooks. Continue?',
      () => {
        inventory = [];
        logs = [];
        workbookArchives = [];
        renderWorkbookArchive();
        cart = [];
        saveState();
        refreshAllUI();
        showToast('All data cleared.', 'info');
      }
    );
  });

  document.getElementById('btnExportExcel').addEventListener('click', exportToExcel);

  // Adjust modal
  document.getElementById('adjustForm').addEventListener('submit', handleAdjustSubmit);
  document.getElementById('adjustDeltaBoxes').addEventListener('input', updateAdjustPreview);
  document.getElementById('adjustDeltaKgs').addEventListener('input', updateAdjustPreview);

  // POS events
  document.getElementById('posSearch').addEventListener('input', renderPosProducts);
  document.getElementById('btnClearCart').addEventListener('click', clearCart);
  document.getElementById('btnCompleteSale').addEventListener('click', completeSale);
  ['posDiscount', 'posExtra'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => updateCartTotalsOnly());
  });

  // Sale Kg Popup Modal events
  document.getElementById('saleKgForm').addEventListener('submit', handleSaleKgSubmit);
  document.getElementById('saleKgInput').addEventListener('input', updateSaleKgPreview);
  document.getElementById('saleKgModal').addEventListener('click', (e) => {
    if (e.target.id === 'saleKgModal') closeSaleKgModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.getElementById('saleKgModal').classList.contains('hidden')) {
      closeSaleKgModal();
    }
  });

  // Receipt copy
  document.getElementById('btnCopyReceipt').addEventListener('click', copyReceiptToClipboard);

  // Logs filter
  document.getElementById('logFilter').addEventListener('change', renderLogs);

  // Excel Import
  const fileInput = document.getElementById('excelFileInput');
  const dropZone = document.getElementById('dropZone');
  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) handleExcelFile(e.target.files[0]);
  });
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('border-brand-500', 'bg-brand-50');
  });
  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('border-brand-500', 'bg-brand-50');
  });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('border-brand-500', 'bg-brand-50');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleExcelFile(e.dataTransfer.files[0]);
    }
  });
  document.getElementById('sheetSelector').addEventListener('change', loadSelectedSheetPreview);
  document.getElementById('btnImportCurrentSheet').addEventListener('click', importSelectedSheet);
  document.getElementById('btnImportAllSheets').addEventListener('click', importAllSheets);

  // Confirm modal buttons
  document.getElementById('confirmCancelBtn').addEventListener('click', closeConfirmModal);
  document.getElementById('confirmOkBtn').addEventListener('click', () => {
    const fn = confirmCallback;
    closeConfirmModal();
    if (typeof fn === 'function') fn();
  });
}

async function initApp() {
  try {
    const state = await LocalDatabase.load();
    if (state) {
      inventory = state.inventory; logs = state.logs; workbookArchives = state.workbookArchives;
    } else { loadState(); saveState(); }
  } catch (err) {
    loadState();
    LocalDatabase.status('MongoDB unavailable. Open the Ricky\'s Meat Shop desktop shortcut or Start Sales.cmd, then use http://localhost:3000. Browser data is available for export.');
  }
  const combined = RmtExcel.consolidateInventory(inventory);
  if (JSON.stringify(combined) !== JSON.stringify(inventory)) { inventory = combined; saveState(); }
  renderWorkbookArchive();
  bindEvents();
  switchTab('inventory');
  updateFormLiveRate();
  refreshAllUI();
}

// Bootstrap application safely regardless of document ready state
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
