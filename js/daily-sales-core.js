'use strict';
const DailySalesCore = (() => {
  const zone = 'Asia/Manila';
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  function validDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
  }
  function dayKey(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  function saleDate(value) {
    if (typeof value === 'number' && value > 0 && value < 2958466) {
      // Excel's 1900 date system; these dates represent local shop time.
      if (Math.floor(value) === 60) return null; // Excel's non-existent 1900-02-29.
      const day = new Date(Date.UTC(1899, 11, 31) + (Math.floor(value) - (value > 60 ? 1 : 0)) * 86400000);
      return day.toISOString().slice(0, 10);
    }
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (validDate(text)) return text;
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text) || !validDate(text.slice(0, 10))) return null;
    if (!Number.isFinite(Date.parse(text))) return null;
    return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? dayKey(text) : text.slice(0, 10);
  }
  function number(value) {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const parsed = typeof value === 'number' ? value : Number(String(value).replace(/PHP|₱|,/gi, '').trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  function collect(logs) {
    const sales = []; let undated = 0;
    for (const log of logs) {
      const imported = log.excelRecord;
      if (log.type !== 'sale' && !(imported && String(imported.Type).trim().toLowerCase() === 'sale')) continue;
      const date = saleDate(imported ? imported['Date & Time'] : log.timestamp);
      if (!date) { undated++; continue; }
      const weight = number(imported ? imported['Kgs Change'] : log.totalKgs);
      const items = !imported && Array.isArray(log.items) ? log.items : [];
      sales.push({ id: log.id, date, timestamp: imported ? imported['Date & Time'] : log.timestamp,
        amount: number(imported ? imported['Amount (PHP)'] : log.amount),
        weight: imported && weight !== null ? Math.abs(weight) : weight,
        customer: imported ? 'Imported sale' : log.customer || 'Sales transaction',
        items, discount: number(log.discount), extra: number(log.extra),
        details: imported ? String(imported.Details || '') : items.filter(Boolean).map(item => `${item.name} (${item.kgsSold} kg)`).join(', ') });
    }
    return { sales, undated };
  }
  const cents = value => Math.round((value + Number.EPSILON) * 100);
  function receiptItems(sale) {
    if (!sale.items?.length || sale.amount === null || sale.amount < 0) return [];
    const products = new Map();
    for (const item of sale.items) {
      // Match the inventory's product names even after a stock import changes IDs.
      const name = String(item?.name ?? '').trim().replace(/\s+/g, ' ');
      const key = name.toLowerCase();
      const weight = number(item?.kgsSold);
      if (!name || weight === null || weight < 0) return [];
      const ratePerKg = number(item.ratePerKg);
      let gross = number(item.lineTotal);
      if (gross === null) {
        if (ratePerKg !== null) gross = weight * ratePerKg;
        else if (sale.items.length === 1 && !sale.discount && !sale.extra) gross = sale.amount;
        else return []; // A partial receipt cannot be split reliably.
      }
      const grossCents = cents(gross);
      if (gross < 0 || !Number.isSafeInteger(grossCents)) return [];
      const line = products.get(key) || { key, name, ratePerKg, weight: 0, grossCents: 0 };
      if (line.ratePerKg !== ratePerKg) line.ratePerKg = null;
      line.weight += weight;
      line.grossCents += grossCents;
      products.set(key, line);
    }
    const lines = [...products.values()];
    const net = cents(sale.amount);
    const subtotal = lines.reduce((sum, line) => sum + line.grossCents, 0);
    if (!Number.isSafeInteger(net) || !Number.isSafeInteger(subtotal)) return [];
    if (lines.length === 1) lines[0].netCents = net;
    else if (net === subtotal) {
      for (const line of lines) line.netCents = line.grossCents;
    } else {
      if (!subtotal) return [];
      // Share receipt adjustments by value. Give leftover centavos to the
      // largest fractions so the item totals always add up to the paid amount.
      let remaining = net;
      const shares = lines.map(line => {
        const numerator = BigInt(net) * BigInt(line.grossCents);
        line.netCents = Number(numerator / BigInt(subtotal));
        remaining -= line.netCents;
        return { line, remainder: Number(numerator % BigInt(subtotal)) };
      });
      shares.sort((a, b) => b.remainder - a.remainder);
      for (let i = 0; i < remaining; i++) shares[i].line.netCents++;
    }
    return lines;
  }
  function summarizeItems(rows) {
    const products = new Map();
    const unitemized = { count: 0, netCents: 0 };
    let adjusted = false;
    for (const sale of rows) {
      const lines = receiptItems(sale);
      if (!lines.length) {
        unitemized.count++;
        unitemized.netCents += cents(sale.amount || 0);
        continue;
      }
      for (const { key, name, weight, ratePerKg, grossCents, netCents } of lines) {
        const product = products.get(key) || { name, weight: 0, grossCents: 0, netCents: 0, receipts: [] };
        product.weight += weight;
        product.grossCents += grossCents;
        product.netCents += netCents;
        product.receipts.push({ id: sale.id, timestamp: sale.timestamp, weight, ratePerKg, grossCents, netCents });
        products.set(key, product);
        if (netCents !== grossCents) adjusted = true;
      }
    }
    const items = [...products.values()].sort((a, b) => b.netCents - a.netCents || a.name.localeCompare(b.name));
    return { items, adjusted, unitemized };
  }
  function summarize(sales, date) {
    const rows = sales.filter(sale => sale.date === date);
    return { rows, ...summarizeItems(rows), count: rows.length, amount: rows.reduce((sum, sale) => sum + (sale.amount || 0), 0),
      weight: rows.reduce((sum, sale) => sum + (sale.weight || 0), 0),
      incomplete: rows.some(sale => sale.amount === null || sale.weight === null) };
  }
  function shiftMonth(date, offset) {
    const source = new Date(date + 'T12:00:00Z');
    const first = new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth() + offset, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(source.getUTCDate(), last));
    return first.toISOString().slice(0, 10);
  }
  return { zone, validDate, dayKey, saleDate, collect, summarize, shiftMonth };
})();
if (typeof module !== 'undefined') module.exports = DailySalesCore;
