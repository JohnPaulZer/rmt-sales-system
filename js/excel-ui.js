'use strict';

let loadedFile = null;

function fillProductDropdown() {
  const select = document.getElementById('inputName');
  const selected = select.value;
  const names = [...new Map([...PRODUCT_CATALOG, ...inventory].map(p => [RmtExcel.productKey(p.name), p.name])).values()];
  select.innerHTML = '<option value="">Choose a product</option>' + names.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  select.value = names.includes(selected) ? selected : '';
}

function fillSheetFilters() {
  const categories = [...new Set(inventory.map(item => item.category || ''))];
  for (const id of ['inventorySheetFilter', 'posSheetFilter']) {
    const el = document.getElementById(id), selected = el.value;
    el.innerHTML = '<option value="">All categories</option>' + categories.filter(Boolean).map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    el.value = categories.includes(selected) ? selected : '';
  }
}

function bytesToBase64(bytes) {
  let result = '';
  for (let i = 0; i < bytes.length; i += 32768) result += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(result);
}

function handleExcelFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = event => {
    try {
      const data = bytesToBase64(new Uint8Array(event.target.result));
      const workbook = RmtExcel.read(data);
      loadedWorkbook = workbook;
      loadedFile = { id: uid('workbook'), name: file.name, data };
      showLoadedWorkbook();
      showToast(`Loaded ${file.name}. Review the sheets before importing.`, 'success');
    } catch (err) { showToast(`Could not read workbook: ${err.message}`, 'error'); }
  };
  reader.onerror = () => showToast('The file could not be read.', 'error');
  reader.readAsArrayBuffer(file);
}

function showLoadedWorkbook() {
  document.getElementById('importFileName').textContent = `${loadedFile.name} (${loadedWorkbook.SheetNames.length} sheets)`;
  const sel = document.getElementById('sheetSelector');
  sel.innerHTML = loadedWorkbook.SheetNames.filter(name => name !== '_RMT App State').map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  document.getElementById('importPreviewSection').classList.remove('hidden');
  loadSelectedSheetPreview();
}

function loadSelectedSheetPreview() {
  if (!loadedWorkbook) return;
  const name = document.getElementById('sheetSelector').value;
  const ws = loadedWorkbook.Sheets[name];
  const data = RmtExcel.extract(ws);
  const map = RmtExcel.detect(data.headers);
  const options = '<option value="-1">Not present</option>' + data.headers.map((h, i) => `<option value="${i}">${escapeHtml(h || `Column ${i + 1}`)}</option>`).join('');
  for (const [id, key] of [['mapNameCol', 'nameCol'], ['mapStockCol', 'stockCol'], ['mapKgsCol', 'kgsCol'], ['mapPriceCol', 'priceCol']]) {
    const el = document.getElementById(id); el.innerHTML = options; el.value = String(map[key]);
  }
  // Show every physical row and column, including titles, totals, notes, and blank cells.
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  const rows = [];
  for (let r = 0; r <= range.e.r; r++) {
    const cells = [];
    for (let c = 0; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      const val = cell?.t === 'e' ? cell.w || '#ERROR' : cell?.v ?? '';
      cells.push(`<td class="py-2 px-3 whitespace-nowrap text-stone-700" title="${escapeHtml(cell?.f ? '=' + cell.f : '')}">${escapeHtml(val)}</td>`);
    }
    rows.push(`<tr><th class="px-3 text-stone-400">${r + 1}</th>${cells.join('')}</tr>`);
  }
  document.getElementById('importPreviewHead').innerHTML = '<tr><th>Row</th>' + Array.from({ length: range.e.c + 1 }, (_, c) => `<th class="py-2 px-3">${XLSX.utils.encode_col(c)}</th>`).join('') + '</tr>';
  document.getElementById('importPreviewBody').innerHTML = rows.join('');
  document.getElementById('importSummary').textContent = map.nameCol >= 0
    ? `${data.rows.length} non-empty rows. One row per product. Stock-balance imports use the latest dated balance; new-delivery imports add to remaining stock.`
    : 'This sheet is preserved in full. It will not be treated as products.';
}

function performWorkbookImport(allSheets) {
  if (!loadedWorkbook || !loadedFile) return;
  try {
    const state = RmtExcel.backup(loadedWorkbook);
    if (state && (state.business?.id || 'meatshop') !== BusinessContext.current.id) {
      throw new Error('This backup belongs to a different business. Switch to that business before restoring it. Older backups belong to Ricky\'s Meatshop.');
    }
    const existingArchive = workbookArchives.find(a => a.data === loadedFile.data);
    const archive = existingArchive || loadedFile;
    const selected = document.getElementById('sheetSelector').value;
    const mode = document.getElementById('importMode').value;
    if (mode === 'add' && allSheets && loadedWorkbook.SheetNames.length > 1) throw new Error('For new deliveries, choose the delivery sheet and click Import Selected Sheet.');
    const sheets = state && allSheets ? ['Current Inventory'] : allSheets
      ? loadedWorkbook.SheetNames.filter(name => RmtExcel.detect(RmtExcel.extract(loadedWorkbook.Sheets[name]).headers).nameCol >= 0)
      : [selected];
    const overrides = allSheets ? {} : {
      nameCol: Number(document.getElementById('mapNameCol').value), stockCol: Number(document.getElementById('mapStockCol').value),
      kgsCol: Number(document.getElementById('mapKgsCol').value), priceCol: Number(document.getElementById('mapPriceCol').value),
    };
    if (mode === 'add') {
      const headers = RmtExcel.extract(loadedWorkbook.Sheets[selected]).headers;
      const added = headers.findIndex(h => /^add kilo/i.test(h.trim()));
      if (added >= 0) overrides.kgsCol = added;
      else if (headers.some(h => /^previous remaining|^total remaining|^total kilo/i.test(h.trim()))) {
        throw new Error('This is a remaining-balance sheet. Choose Update Stock Balances, or select a delivery sheet with an ADD KILO column.');
      }
    }
    let incoming = sheets.flatMap(name => RmtExcel.parseInventory(loadedWorkbook, name, overrides, archive.id));
    if (!incoming.length && !(state && allSheets && mode === 'replace')) throw new Error('No product rows found. Select an inventory sheet.');
    if (state) {
      incoming = incoming.map(item => {
        const saved = state.inventory.find(old => old.id === item.id);
        return saved ? { ...saved, ...item, source: saved.source } : item;
      });
    }
    const nextArchives = [...workbookArchives];
    for (const source of state ? state.archives : [archive]) {
      if (!nextArchives.some(a => a.data === source.data)) nextArchives.push(source);
    }
    const replace = mode === 'replace';
    const added = mode === 'add' ? RmtExcel.addStock(inventory, incoming) : null;
    const nextInventory = added ? added.inventory : RmtExcel.mergeInventory(replace ? [] : inventory, incoming);
    let incomingLogs = allSheets ? RmtExcel.parseLogs(loadedWorkbook) : [];
    if (state && allSheets && JSON.stringify(RmtExcel.logRows(incomingLogs)) === JSON.stringify(RmtExcel.logRows(state.logs))) incomingLogs = state.logs;
    const nextLogs = [...(added?.changes || []).map(change => ({ ...change, id: uid('log'), type: 'add', timestamp: new Date().toISOString(), note: `Delivery imported from ${loadedFile.name} / ${selected}` })), ...logs];
    for (const log of incomingLogs) {
      if (!nextLogs.some(old => old.id === log.id || (old.excelRecord && log.excelRecord && JSON.stringify(old.excelRecord) === JSON.stringify(log.excelRecord)))) nextLogs.push(log);
    }
    const commit = () => {
      const previous = { inventory, logs, workbookArchives };
      inventory = nextInventory; logs = nextLogs; workbookArchives = nextArchives;
      if (!saveState()) {
        inventory = previous.inventory; logs = previous.logs; workbookArchives = previous.workbookArchives;
        return;
      }
      cart = []; resetItemForm(); refreshAllUI(); renderWorkbookArchive();
      switchTab('inventory');
      showToast(added ? `Added new stock for ${added.changes.length} product(s). Previously imported deliveries were skipped.` : `Updated stock balances. ${nextInventory.length} products, with no duplicate names.`, 'success');
    };
    if (replace) openConfirmModal('Replace inventory', `Replace ${BusinessContext.current.name} inventory with ${RmtExcel.consolidateInventory(incoming).length} products? Saved source workbooks and sales logs will be kept.`, commit);
    else commit();
  } catch (err) { showToast(`Import stopped: ${err.message}`, 'error'); }
}

function importSelectedSheet() { performWorkbookImport(false); }
function importAllSheets() { performWorkbookImport(true); }

function renderWorkbookArchive() {
  const select = document.getElementById('savedWorkbookSelector');
  const value = select.value;
  select.innerHTML = '<option value="">Choose a saved workbook</option>' + workbookArchives.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join('');
  select.value = value;
  document.getElementById('savedWorkbookCount').textContent = `${workbookArchives.length} original workbook(s) saved`;
}

function viewSavedWorkbook() {
  const archive = workbookArchives.find(a => a.id === document.getElementById('savedWorkbookSelector').value);
  if (!archive) return;
  loadedFile = archive; loadedWorkbook = RmtExcel.read(archive.data); showLoadedWorkbook();
}

function downloadOriginalWorkbook() {
  const archive = workbookArchives.find(a => a.id === document.getElementById('savedWorkbookSelector').value);
  if (!archive) { showToast('Choose a saved workbook first.', 'info'); return; }
  const bytes = Uint8Array.from(atob(archive.data), char => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const a = document.createElement('a'); a.href = url; a.download = archive.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportToExcel() {
  try {
    const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const wb = RmtExcel.buildWorkbook(inventory, logs, workbookArchives, stamp, BusinessContext.current);
    XLSX.writeFile(wb, `${BusinessContext.current.filePrefix}_INVENTORY_SALES_${stamp}.xlsx`, { compression: true });
    showToast(`Exported ${BusinessContext.current.name} inventory, sales, logs, and saved workbooks.`, 'success');
  } catch (err) { showToast(`Export failed: ${err.message}`, 'error'); }
}
