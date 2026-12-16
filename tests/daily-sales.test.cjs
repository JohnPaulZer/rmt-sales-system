const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../js/daily-sales-core');
test('sales are grouped by Philippine calendar days across midnight and year boundaries', () => {
  assert.equal(core.saleDate('2026-12-15T15:59:59Z'), '2026-12-15');
  assert.equal(core.saleDate('2026-12-15T16:00:00Z'), '2026-12-16');
  assert.equal(core.saleDate('2026-12-16T15:59:59Z'), '2026-12-16');
  assert.equal(core.saleDate('2026-12-31T16:00:00Z'), '2027-01-01');
  assert.equal(core.saleDate('2026-12-16T00:01:00+08:00'), '2026-12-16');
  assert.equal(core.saleDate('2026-12-16 23:59:00'), '2026-12-16');
  assert.equal(core.saleDate('2026-12-16'), '2026-12-16');
  assert.equal(core.saleDate('2026-02-30'), null);
  assert.equal(core.saleDate('03/04/2026'), null, 'Ambiguous imported dates must not be guessed');
  assert.equal(core.saleDate(61.5), '1900-03-01');
  assert.equal(core.saleDate(60), null);
});
test('daily totals include only sales on the chosen date and preserve missing-value warnings', () => {
  const { sales, undated } = core.collect([
    { type: 'sale', timestamp: '2026-12-15T16:00:00Z', amount: 100, totalKgs: 1 },
    { type: 'sale', timestamp: '2026-12-16T15:59:59Z', amount: 250, totalKgs: 2 },
    { type: 'sale', timestamp: '2026-12-16T16:00:00Z', amount: 900, totalKgs: 9 },
    { type: 'add', timestamp: '2026-12-16', amount: 9999 },
    { type: 'imported', excelRecord: { Type: 'SALE', 'Date & Time': '2026-12-16', 'Amount (PHP)': '₱1,200.50', 'Kgs Change': -3 } },
    { type: 'sale', timestamp: 'unknown', amount: 100 },
    { type: 'sale', timestamp: '2026-12-16', amount: null, totalKgs: null }
  ]);
  assert.equal(undated, 1);
  const day = core.summarize(sales, '2026-12-16');
  assert.equal(day.amount, 1550.5); assert.equal(day.weight, 6); assert.equal(day.count, 4);
  assert.equal(day.incomplete, true);
  assert.equal(core.summarize(sales, '2026-12-14').count, 0);
});
test('month navigation clamps month ends, including leap years', () => {
  assert.equal(core.shiftMonth('2024-01-31', 1), '2024-02-29');
  assert.equal(core.shiftMonth('2025-03-31', -1), '2025-02-28');
  assert.equal(core.shiftMonth('2026-12-16', 1), '2027-01-16');
});
test('item totals use the saved lines across receipts, with one entry per product per receipt', () => {
  const logs = [
    { type: 'sale', id: 'first', timestamp: '2026-12-15T16:00:00Z', amount: 270, totalKgs: 3, discount: 35, extra: 5,
      items: [
        { itemId: '1', name: 'Pork Belly', kgsSold: 1, ratePerKg: 100, lineTotal: 100 },
        { itemId: '1', name: 'Pork Belly', kgsSold: 1, ratePerKg: 100, lineTotal: 100 },
        { itemId: '2', name: 'KASIM', kgsSold: 1, lineTotal: 100 }
      ] },
    { type: 'sale', id: 'second', timestamp: '2026-12-16T15:59:59Z', amount: 131.23, totalKgs: 1,
      items: [{ itemId: '3', name: ' PORK   BELLY ', kgsSold: 1, ratePerKg: 131.22, entryCount: 2, lineTotal: 131.23 }] },
    { type: 'sale', timestamp: '2026-12-16T16:00:00Z', amount: 500, totalKgs: 5, items: [{ name: 'KASIM', kgsSold: 5, lineTotal: 500 }] },
    { type: 'add', timestamp: '2026-12-16', amount: 9999, items: [{ name: 'KASIM', kgsSold: 5, lineTotal: 9999 }] }
  ];
  const saved = structuredClone(logs);
  const { sales } = core.collect(logs);
  const day = core.summarize(sales, '2026-12-16');
  assert.equal(day.adjusted, true);
  assert.deepEqual(day.items.map(i => [i.name, i.weight, i.grossCents, i.netCents, i.receipts.length]),
    [['Pork Belly', 3, 33123, 31123, 2], ['KASIM', 1, 10000, 9000, 1]]);
  assert.deepEqual(day.items[0].receipts.map(r => [r.id, r.weight, r.netCents]), [['first', 2, 18000], ['second', 1, 13123]]);
  assert.equal(day.items.reduce((sum, i) => sum + i.netCents, 0), Math.round(day.amount * 100));
  assert.equal(core.summarize(sales, '2026-12-17').items[0].netCents, 50000);
  assert.deepEqual(core.summarize(sales, '2026-12-14').items, []);
  assert.deepEqual(logs, saved);
});
test('adjusted receipts allocate whole centavos, including extra charges and fully discounted items', () => {
  const items = ['A', 'B', 'C'].map(name => ({ name, kgsSold: 0.5, ratePerKg: 2 }));
  const dayFor = (amount, discount, extra) => core.summarize(core.collect([
    { type: 'sale', timestamp: '2026-12-16', amount, discount, extra, items, totalKgs: 1.5 }
  ]).sales, '2026-12-16');
  assert.deepEqual(dayFor(3.01, 0, 0.01).items.map(i => i.netCents), [101, 100, 100]);
  assert.deepEqual(dayFor(2.99, 0.01, 0).items.map(i => i.netCents), [100, 100, 99]);
  assert.deepEqual(dayFor(0, 5, 0).items.map(i => i.netCents), [0, 0, 0]);
  assert.equal(dayFor(3, 0, 0).adjusted, false);
});
test('incomplete and imported receipts stay separate from item earnings', () => {
  const { sales } = core.collect([
    { type: 'imported', excelRecord: { Type: 'SALE', 'Date & Time': '2026-12-16', Details: 'KASIM (1kg)', 'Amount (PHP)': '₱210', 'Kgs Change': -1 } },
    { type: 'sale', timestamp: '2026-12-16', amount: 501, totalKgs: 2, items: [{ name: 'KASIM', kgsSold: 1, lineTotal: 200 }, { name: 'B', kgsSold: 1 }] },
    { type: 'sale', timestamp: '2026-12-16', amount: 90, totalKgs: 1, items: [{ name: 'KASIM', kgsSold: 1 }] },
    { type: 'sale', timestamp: '2026-12-16', amount: null, totalKgs: 1, items: [{ name: 'Other', kgsSold: 1, lineTotal: 200 }] }
  ]);
  const day = core.summarize(sales, '2026-12-16');
  assert.equal(day.amount, 801);
  assert.deepEqual(day.unitemized, { count: 3, netCents: 71100 });
  assert.deepEqual(day.items.map(i => [i.name, i.weight, i.netCents]), [['KASIM', 1, 9000]]);
});
