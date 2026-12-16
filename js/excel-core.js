'use strict';

// Workbook parsing is kept separate from the UI so real files can be regression tested.
const RmtExcel = (() => {
  const readOptions = { cellFormula: true, cellNF: true, cellStyles: true, sheetStubs: true };
  const normalize = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const clone = value => JSON.parse(JSON.stringify(value));
  const blank = value => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
  const read = data => XLSX.read(data, { ...readOptions, type: 'base64' });

  function detect(headers) {
    const h = headers.map(normalize);
    const exact = names => {
      for (const name of names) { const i = h.indexOf(name); if (i >= 0) return i; }
      return -1;
    };
    return {
      nameCol: exact(['item name', 'items', 'product', 'product name', 'item', 'description', 'name']),
      stockCol: exact(['current stock (boxes)', 'boxes', 'stock (boxes)', 'box', 'quantity', 'qty', 'stock']),
      kgsCol: exact(['remaining weight (kgs)', 'total remaining', 'total kilo', 'weight (kg)', 'weight (kgs)', 'weight', 'kgs', 'kg', 'total weight (kgs)']),
      priceCol: exact(['price', 'price (/kg)', 'price per kg', 'rate', 'srp', 'cost']),
      categoryCol: exact(['category / sheet', 'category']),
      basisCol: exact(['pricing basis', 'basis']),
      rateCol: exact(['auto rate per kg', 'rate per kg']),
      updatedCol: exact(['last updated']),
      thresholdCol: exact(['low stock alert (kg)']),
      idCol: exact(['item id']),
    };
  }

  function extract(ws) {
    if (!ws || !ws['!ref']) return { headers: [], rows: [], rowNumbers: [], headerRow: -1 };
    const range = XLSX.utils.decode_range(ws['!ref']);
    // Start at A1 so physical row and column addresses stay correct, even with leading blanks.
    const all = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: true, range: { s: { r: 0, c: 0 }, e: range.e } });
    const headerRow = all.findIndex(row => detect(row).nameCol >= 0 || row.some(v => normalize(v) === 'date & time'));
    if (headerRow < 0) return { headers: [], rows: [], rowNumbers: [], headerRow, all };
    const headers = Array.from({ length: range.e.c + 1 }, (_, i) => String(all[headerRow][i] ?? ''));
    const rows = [], rowNumbers = [];
    all.slice(headerRow + 1).forEach((row, i) => {
      if (row.some(v => !blank(v))) { rows.push(row); rowNumbers.push(headerRow + i + 2); }
    });
    return { headers, rows, rowNumbers, headerRow, all };
  }

  function number(value, label) {
    if (blank(value)) return null;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const text = String(value).trim().replace(/[₱,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
    if (text && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) && Number.isFinite(Number(text))) return Number(text);
    throw new Error(`${label}: "${value}" is not a number. Correct the column mapping or the source cell.`);
  }

  function parseInventory(wb, sheetName, overrides = {}, archiveId = '') {
    const data = extract(wb.Sheets[sheetName]);
    const map = { ...detect(data.headers), ...overrides };
    if (map.nameCol < 0) throw new Error(`"${sheetName}" is not an inventory sheet. Select a stock sheet.`);
    const mapped = [map.nameCol, map.stockCol, map.kgsCol, map.priceCol].filter(i => i >= 0);
    if (new Set(mapped).size !== mapped.length) throw new Error('Each inventory field needs a different column.');
    return data.rows.flatMap((row, i) => {
      const name = row[map.nameCol];
      if (blank(name) || /^(grand\s*total|sub\s*total|total)$/i.test(String(name).trim())) return [];
      const rowNumber = data.rowNumbers[i];
      const value = key => map[key] >= 0 ? row[map[key]] ?? null : null;
      const numeric = key => {
        const cell = map[key] >= 0 ? wb.Sheets[sheetName][XLSX.utils.encode_cell({ r: rowNumber - 1, c: map[key] })] : null;
        if (cell?.t === 'e' || (cell?.f && blank(cell.v))) throw new Error(`${sheetName}, row ${rowNumber}: formula has no usable result. Recalculate and save it in Excel first.`);
        return number(value(key), `${sheetName}, row ${rowNumber}, ${data.headers[map[key]] || key}`);
      };
      const basisValue = normalize(value('basisCol'));
      if (basisValue && !['per box', 'boxes', 'box', 'per kg', 'kgs', 'kg'].includes(basisValue)) throw new Error(`${sheetName}, row ${rowNumber}: unsupported pricing basis.`);
      const basis = ['per box', 'boxes', 'box'].includes(basisValue) ? 'boxes' : 'kgs';
      const stock = numeric('stockCol'), kgs = numeric('kgsCol'), price = numeric('priceCol');
      const rate = map.rateCol >= 0 ? numeric('rateCol') : basis === 'kgs' ? price : stock > 0 && kgs > 0 ? price * stock / kgs : price;
      return [{
        name: String(name), category: value('categoryCol') ?? sheetName, stock, kgs, price, basis,
        pricePerKg: rate, lowThreshold: map.thresholdCol >= 0 ? numeric('thresholdCol') : 10,
        updatedAt: value('updatedCol') ?? new Date().toISOString(),
        ...(value('idCol') ? { id: String(value('idCol')) } : {}),
        source: { archiveId, sheetName, rowNumber, year: Number(String(wb.Sheets[sheetName].A1?.v || '').match(/\b(20\d{2})\b/)?.[1]) || undefined, headers: data.headers, values: row, openingKgs: kgs },
      }];
    });
  }

  const productKey = name => normalize(name);
  const addQuantity = (a, b) => blank(a) && blank(b) ? null : Number(((Number(a) || 0) + (Number(b) || 0)).toFixed(10));
  const receiptKey = item => item.source?.archiveId ? `${item.source.archiveId}|${item.source.sheetName}|${item.source.rowNumber}` : null;

  function snapshotDate(item) {
    const name = item.source?.sheetName || item.category || '';
    const match = name.toUpperCase().match(/(JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUN(?:E)?|JUL(?:Y)?|AUG(?:UST)?|SEP(?:TEMBER)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?)\s*(\d{1,2})/);
    if (!match) return 0;
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const year = item.source?.year || Number(name.match(/\b(20\d{2})\b/)?.[1]) || 2026;
    return year * 10000 + (months.indexOf(match[1].slice(0, 3)) + 1) * 100 + Number(match[2]);
  }

  function consolidateInventory(items) {
    const groups = new Map();
    for (const item of items) {
      const key = productKey(item.name);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return [...groups.values()].map(group => {
      // Daily remaining balances already include earlier deliveries. Never sum them.
      const selected = group.reduce((last, item) => snapshotDate(item) >= snapshotDate(last) ? item : last);
      const item = clone(selected);
      item.id ||= `item_${crypto.randomUUID()}`;
      if (item.category === item.source?.sheetName) item.category = 'RMT';
      item.appliedStockRows = [...new Set(group.flatMap(row => [...(row.appliedStockRows || []), receiptKey(row)]).filter(Boolean))];
      return item;
    });
  }

  function mergeInventory(current, incoming) {
    const result = consolidateInventory(current);
    for (const item of consolidateInventory(incoming)) {
      const idx = result.findIndex(old => productKey(old.name) === productKey(item.name));
      if (idx >= 0) result[idx] = { ...result[idx], ...item, id: result[idx].id,
        appliedStockRows: [...new Set([...(result[idx].appliedStockRows || []), ...item.appliedStockRows])] };
      else result.push(item);
    }
    return result;
  }

  function addStock(current, incoming) {
    const result = consolidateInventory(current), changes = [];
    for (const delivery of incoming) {
      let item = result.find(old => productKey(old.name) === productKey(delivery.name));
      const key = receiptKey(delivery);
      if (key && item?.appliedStockRows?.includes(key)) continue;
      if ((delivery.kgs ?? 0) < 0 || (delivery.stock ?? 0) < 0) throw new Error('New stock quantities cannot be negative.');
      if (!(delivery.kgs > 0 || delivery.stock > 0)) continue;
      if (!item) {
        item = { ...clone(delivery), id: delivery.id || `item_${crypto.randomUUID()}`, stock: null, kgs: null, appliedStockRows: [] };
        if (item.category === item.source?.sheetName) item.category = 'RMT';
        result.push(item);
      }
      item.stock = addQuantity(item.stock, delivery.stock);
      item.kgs = addQuantity(item.kgs, delivery.kgs);
      if (!blank(delivery.price)) {
        item.price = delivery.price; item.basis = delivery.basis; item.pricePerKg = delivery.pricePerKg;
      }
      item.updatedAt = new Date().toISOString();
      if (key) item.appliedStockRows.push(key);
      changes.push({ itemId: item.id, itemName: item.name, deltaBoxes: delivery.stock || 0, deltaKgs: delivery.kgs || 0 });
    }
    return { inventory: result, changes };
  }

  function rate(item) {
    if (item.basis === 'kgs') return item.price;
    return item.pricePerKg ?? (item.kgs > 0 ? item.price * item.stock / item.kgs : item.price);
  }

  function inventoryRows(items) {
    return items.map(item => ({
      'Item Name': item.name, 'Category / Sheet': item.category,
      'Current Stock (Boxes)': item.stock, 'Remaining Weight (Kgs)': item.kgs,
      'Price': item.price, 'Pricing Basis': item.basis === 'boxes' ? 'Per Box' : 'Per Kg',
      'Auto Rate per Kg': rate(item),
      'Remaining Value (PHP)': blank(item.kgs) || blank(rate(item)) ? null : Math.round(item.kgs * rate(item) * 100) / 100,
      'Status': blank(item.kgs) ? 'Not specified' : item.kgs <= 0 ? 'Out of Kgs' : item.kgs <= item.lowThreshold ? 'Low Kgs' : 'In Stock',
      'Last Updated': item.updatedAt, 'Low Stock Alert (kg)': item.lowThreshold, 'Item ID': item.id,
    }));
  }

  const logHeaders = ['Date & Time', 'Type', 'Details', 'Boxes Change', 'Kgs Change', 'Amount (PHP)'];
  function logRows(logs) {
    return logs.map(log => log.excelRecord || {
      'Date & Time': log.timestamp, 'Type': log.type.toUpperCase(),
      'Details': log.type === 'sale' ? (log.items || []).map(i => `${i.name} (${i.kgsSold}kg)`).join('; ') : `${log.itemName} (${log.note || ''})`,
      'Boxes Change': log.type === 'sale' ? 0 : log.deltaBoxes,
      'Kgs Change': log.type === 'sale' ? -log.totalKgs : log.deltaKgs, 'Amount (PHP)': log.amount ?? 0,
    });
  }

  function parseLogs(wb) {
    const ws = wb.Sheets['Sales & Stock Logs'];
    if (!ws) return [];
    const data = extract(ws);
    if (!data.headers.includes('Date & Time') || !data.headers.includes('Type')) return [];
    return data.rows.map(row => ({
      id: `log_${crypto.randomUUID()}`, type: 'imported', readOnly: true,
      excelRecord: Object.fromEntries(data.headers.map((h, i) => [h, row[i] ?? null])),
    }));
  }

  function backup(wb) {
    const ws = wb.Sheets['_RMT App State'];
    if (!ws || ws.A1?.v !== 'RMT_BACKUP_V1') return null;
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    const state = JSON.parse(rows.slice(1).map(r => r[0] || '').join(''));
    if (state.version !== 1 || !Array.isArray(state.inventory) || !Array.isArray(state.logs) || !Array.isArray(state.archives)) throw new Error('Invalid RMT backup.');
    return state;
  }

  function buildWorkbook(items, logs, archives, stamp, business) {
    const wb = XLSX.utils.book_new();
    const invHeaders = Object.keys(inventoryRows([{ name: '', basis: 'kgs' }])[0]);
    const inv = XLSX.utils.json_to_sheet(inventoryRows(items), { header: invHeaders });
    inv['!cols'] = invHeaders.map((h, i) => ({ wch: i === 0 ? 30 : Math.max(h.length + 2, 18) }));
    inv['!autofilter'] = { ref: inv['!ref'] };
    XLSX.utils.book_append_sheet(wb, inv, 'Current Inventory');
    const report = [
      [`${business?.name || 'RMT'} - REMAINING STOCK AS OF ${stamp}`],
      ['ITEMS', 'PREVIOUS REMAINING', 'ADD KILO', 'LESS KILO', 'TOTAL REMAINING', 'PRICE', 'AMOUNT', 'BOXES', 'CATEGORY'],
      ...items.map(item => {
        const opening = item.source ? item.source.openingKgs : item.kgs;
        const change = blank(opening) || blank(item.kgs) ? null : Number((item.kgs - opening).toFixed(10));
        return [item.name, opening, change === null ? null : Math.max(0, change), change === null ? null : Math.max(0, -change), item.kgs, rate(item), blank(item.kgs) || blank(rate(item)) ? null : Math.round(item.kgs * rate(item) * 100) / 100, item.stock, item.category];
      }),
    ];
    const ws = XLSX.utils.aoa_to_sheet(report);
    const totalRow = report.length;
    XLSX.utils.sheet_add_aoa(ws, [['TOTAL']], { origin: { r: totalRow, c: 0 } });
    for (const c of [1, 2, 3, 4, 6, 7]) {
      const col = XLSX.utils.encode_col(c);
      ws[`${col}${totalRow + 1}`] = { t: 'n', f: items.length ? `SUM(${col}3:${col}${totalRow})` : '0', v: report.slice(2).reduce((sum, row) => sum + (Number(row[c]) || 0), 0), z: c === 6 ? '#,##0.00' : '#,##0.###' };
    }
    ws['!ref'] = `A1:I${totalRow + 1}`;
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }];
    ws['!cols'] = [30, 23, 18, 18, 23, 18, 22, 14, 28].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, 'RMT Remaining Stock');
    const logSheet = XLSX.utils.json_to_sheet(logRows(logs), { header: logHeaders });
    logSheet['!cols'] = [25, 15, 65, 18, 18, 20].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, logSheet, 'Sales & Stock Logs');
    const index = [];
    archives.forEach((archive, ai) => {
      const source = read(archive.data);
      source.SheetNames.forEach((name, si) => {
        const exportName = `Source ${ai + 1}-${si + 1}`;
        // Stored results are copied as values: original formulas and styles remain in the exact original file.
        const sheet = clone(source.Sheets[name]);
        for (const [address, cell] of Object.entries(sheet)) {
          if (!address.startsWith('!')) { delete cell.f; delete cell.F; }
        }
        XLSX.utils.book_append_sheet(wb, sheet, exportName);
        index.push({ 'Original File': archive.name, 'Original Sheet': name, 'Export Sheet': exportName });
      });
    });
    if (index.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(index), 'Source Index');
    if (business) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ['Business', business.name], ['Business ID', business.id], ['Export date', stamp],
        ['Contents', 'Inventory, sales, stock logs and original workbooks for this business only.']
      ]), 'Business');
    }
    const json = JSON.stringify({ version: 1, inventory: items, logs, archives, ...(business ? { business: { id: business.id, name: business.name } } : {}) });
    const chunks = [['RMT_BACKUP_V1']];
    for (let i = 0; i < json.length; i += 30000) chunks.push([json.slice(i, i + 30000)]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(chunks), '_RMT App State');
    wb.Workbook = { Sheets: wb.SheetNames.map(name => ({ name, Hidden: name === '_RMT App State' ? 1 : 0 })) };
    return wb;
  }
  return { read, readOptions, extract, detect, number, parseInventory, mergeInventory, consolidateInventory, productKey, addStock, receiptKey, inventoryRows, logRows, parseLogs, backup, buildWorkbook };
})();
