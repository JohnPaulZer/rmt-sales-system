'use strict';
const BusinessContext = (() => {
  const requested = new URLSearchParams(location.search).get('business');
  const current = Object.hasOwn(ShopBusinesses, requested) ? ShopBusinesses[requested] : ShopBusinesses.meatshop;
  const selector = document.getElementById('businessSelector');
  let switching = false, navigating = false;
  selector.value = current.id;
  for (const element of document.querySelectorAll('[data-business-name]')) element.textContent = current.name;
  document.title = `${current.name} | Inventory & Sales`;
  selector.addEventListener('change', async () => {
    const next = selector.value;
    selector.value = current.id;
    if (switching || next === current.id || !Object.hasOwn(ShopBusinesses, next)) return;
    switching = true;
    try {
      if (cart.length) {
        await AppDialog.notify('Finish or clear the current sale before switching businesses.', 'warning');
        return;
      }
      // Navigation clears unsaved form fields and workbook previews, but never saved records.
      if (!await AppDialog.confirm('Switch business?', `Open ${ShopBusinesses[next].name}? Saved records stay with ${current.name}. Any unfinished form entries or Excel preview will be cleared.`, 'Switch business')) return;
      document.getElementById('salesSystem').inert = true;
      await LocalDatabase.flush();
      await AppSettings.flush();
      const destination = new URL(location.href);
      destination.search = '';
      destination.searchParams.set('business', next);
      destination.hash = '';
      navigating = true;
      location.assign(destination.href);
    } catch (error) {
      await AppDialog.notify(`Could not switch businesses. ${error.message}`, 'error');
    } finally {
      switching = false;
      if (!navigating) document.getElementById('salesSystem').inert = false;
    }
  });
  return Object.freeze({ current, apiUrl: current.id === 'meatshop' ? '/api/state' : `/api/business-state?business=${current.id}`,
    storageKey: current.id === 'meatshop' ? 'rmt_complete_state_v3' : 'rmt_complete_state_v3_trading' });
})();
