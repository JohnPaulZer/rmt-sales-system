'use strict';
const DailySales = (() => {
  const enabled = BusinessContext.current.id === 'meatshop';
  const byId = id => document.getElementById(id);
  if (!enabled) {
    byId('dailySalesNav').remove();
    byId('tab-daily-sales').remove();
    return { render() {} };
  }
  let selected, currentLogs = [], followToday = true;
  const dateFormat = new Intl.DateTimeFormat('en-PH', { dateStyle: 'full', timeZone: 'UTC' });
  const clockFormat = new Intl.DateTimeFormat('en-PH', { timeZone: DailySalesCore.zone, hour: 'numeric', minute: '2-digit' });
  const label = date => dateFormat.format(new Date(date + 'T12:00:00Z'));
  byId('dailySalesNav').hidden = false;
  byId('dailySalesNav').classList.remove('hidden');
  function choose(date) {
    if (!DailySalesCore.validDate(date) || date < byId('dailySalesDate').min || date > byId('dailySalesDate').max) {
      byId('dailySalesDate').value = selected;
      return;
    }
    followToday = date === DailySalesCore.dayKey(new Date());
    selected = date; render(currentLogs);
  }
  byId('dailySalesDate').addEventListener('change', event => choose(event.target.value));
  byId('dailySalesToday').addEventListener('click', () => choose(DailySalesCore.dayKey(new Date())));
  byId('dailySalesPrev').addEventListener('click', () => choose(DailySalesCore.shiftMonth(selected, -1)));
  byId('dailySalesNext').addEventListener('click', () => choose(DailySalesCore.shiftMonth(selected, 1)));
  byId('dailySalesCalendar').addEventListener('click', event => {
    const button = event.target.closest('[data-sales-date]');
    if (!button) return;
    choose(button.dataset.salesDate);
    byId('dailySalesCalendar').querySelector(`[data-sales-date="${selected}"]`)?.focus({ preventScroll: true });
  });
  function time(sale) {
    const value = sale.timestamp;
    if (typeof value === 'number' && !Number.isInteger(value)) {
      const minutes = Math.floor((value % 1) * 1440 + 0.00001);
      return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    }
    if (typeof value === 'string' && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
      return clockFormat.format(new Date(value));
    }
    return typeof value === 'string' && value.length > 10 ? value.slice(11) : 'Time not recorded';
  }
  function itemAmounts(row, adjusted) {
    return `<span class="daily-item-weight">${formatQty(row.weight)} kg</span>
      ${adjusted ? `<span class="daily-item-gross text-stone-600"><span class="daily-item-label">Gross </span>${formatMoney(row.grossCents / 100)}</span>` : ''}
      <span class="daily-item-net font-semibold"><span class="daily-item-label">Net </span>${formatMoney(row.netCents / 100)}</span>`;
  }
  function renderItems({ count, items, adjusted, unitemized }) {
    const panel = byId('dailySalesItems');
    panel.hidden = count === 0;
    panel.classList.toggle('has-adjustments', adjusted);
    byId('dailySalesItemsHint').hidden = !items.length;
    byId('dailySalesItemHead').hidden = !items.length;
    byId('dailySalesItemList').innerHTML = items.map(item => `<details>
      <summary class="daily-item-row cursor-pointer text-stone-900">
        <span class="daily-item-name"><span class="font-semibold">${escapeHtml(item.name)}</span>
          <span class="block text-xs text-stone-500">${item.receipts.length} receipt${item.receipts.length === 1 ? '' : 's'}</span>
        </span>
        ${itemAmounts(item, adjusted)}
      </summary>
      <ul class="bg-stone-50 text-xs text-stone-700" aria-label="Receipts for ${escapeHtml(item.name)}">
        ${item.receipts.map(receipt => `<li class="daily-item-row">
          <span>${escapeHtml(time(receipt))}${receipt.ratePerKg === null ? '' : ` · <span class="whitespace-nowrap">${formatMoney(receipt.ratePerKg)}/kg</span>`}
            <span class="block text-stone-500">Ref: ${escapeHtml(receipt.id || 'Not recorded')}</span></span>
          ${itemAmounts(receipt, adjusted)}
        </li>`).join('')}
      </ul>
    </details>`).join('');
    byId('dailySalesItemNotice').textContent = [
      adjusted ? 'Net sales include each item’s share of discounts and extra charges, based on its value on the receipt.' : '',
      unitemized.count ? `The daily total includes ${formatMoney(unitemized.netCents / 100)} from ${unitemized.count} sale${unitemized.count === 1 ? '' : 's'} without complete item details.` : ''
    ].filter(Boolean).join(' ');
  }
  function render(logs) {
    const today = DailySalesCore.dayKey(new Date());
    if (followToday) selected = today;
    currentLogs = logs;
    const { sales, undated } = DailySalesCore.collect(logs);
    const summary = DailySalesCore.summarize(sales, selected);
    byId('dailySalesDate').value = selected;
    byId('dailySalesSelectedDate').textContent = label(selected);
    byId('dailySalesTotal').textContent = formatMoney(summary.amount);
    byId('dailySalesCount').textContent = String(summary.count);
    byId('dailySalesWeight').textContent = `${formatQty(summary.weight)} kg`;
    renderItems(summary);
    byId('dailySalesNotice').textContent = [
      undated ? `${undated} sale record(s) have an unrecognized date and cannot be placed on the calendar. Review them in Sales & Stock Logs.` : '',
      summary.incomplete ? 'Some sales have no recorded amount or weight. Totals include only the recorded values.' : ''
    ].filter(Boolean).join(' ');
    const month = selected.slice(0, 7);
    const first = new Date(month + '-01T12:00:00Z');
    const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    byId('dailySalesMonth').textContent = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);
    const counts = new Map();
    for (const sale of sales) counts.set(sale.date, (counts.get(sale.date) || 0) + 1);
    byId('dailySalesPrev').disabled = month === byId('dailySalesDate').min.slice(0, 7);
    byId('dailySalesNext').disabled = month === byId('dailySalesDate').max.slice(0, 7);
    const cells = Array.from({ length: first.getUTCDay() }, () => '<span aria-hidden="true"></span>');
    for (let day = 1; day <= count; day++) {
      const key = `${month}-${String(day).padStart(2, '0')}`;
      const salesCount = counts.get(key) || 0;
      cells.push(`<button type="button" data-sales-date="${key}" aria-pressed="${key === selected}" ${key === today ? 'aria-current="date"' : ''}
        aria-label="${escapeHtml(label(key))}, ${salesCount} sale${salesCount === 1 ? '' : 's'}${key === today ? ', today' : ''}"
        class="daily-sales-day${key === selected ? ' is-selected' : ''}${key === today ? ' is-today' : ''}">
        <span>${day}</span><span class="daily-sales-day-count">${salesCount || ''}</span></button>`);
    }
    byId('dailySalesCalendar').innerHTML = cells.join('');
    byId('dailySalesTableBody').innerHTML = summary.rows.length ? summary.rows.map(sale => `<tr>
      <td class="py-3 px-4 text-sm whitespace-nowrap">${escapeHtml(time(sale))}</td>
      <td class="py-3 px-4"><p class="font-semibold text-stone-900">${escapeHtml(sale.customer)}</p><p class="text-xs text-stone-500">${escapeHtml(sale.details)}</p><p class="text-xs text-stone-500">Ref: ${escapeHtml(sale.id || 'Not recorded')}</p></td>
      <td class="py-3 px-4 text-right whitespace-nowrap">${sale.weight === null ? 'Not recorded' : `${formatQty(sale.weight)} kg`}</td>
      <td class="py-3 px-4 text-right font-semibold whitespace-nowrap">${sale.amount === null ? 'Not recorded' : formatMoney(sale.amount)}</td></tr>`).join('')
      : '<tr><td colspan="4" class="py-10 px-4 text-center text-stone-500">No sales recorded for this date.</td></tr>';
  }
  return { render };
})();
