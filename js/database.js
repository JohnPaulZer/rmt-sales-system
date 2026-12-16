'use strict';
const LocalDatabase = (() => {
  let revision = 0, queue = Promise.resolve(), failed = false, pending = 0;
  const status = text => { document.getElementById('databaseStatus').textContent = text; };
  async function load() {
    const response = await fetch(BusinessContext.apiUrl, { signal: AbortSignal.timeout(15000) });
    if (response.status === 404 && BusinessContext.current.id === 'trading') {
      throw new Error('The background server is from an older app version and does not support Trading. Close the app and reopen it using the updated desktop shortcut.');
    }
    if (!response.ok) throw new Error(response.status === 401 ? 'Please log in to access the sales system.' : 'Cannot connect to the local database. Please try again.');
    const data = await response.json();
    if ((data.businessId !== undefined || BusinessContext.current.id !== 'meatshop') && data.businessId !== BusinessContext.current.id) {
      throw new Error('The server could not verify the selected business. Close and reopen the updated app before continuing.');
    }
    revision = data.revision;
    status('Connected to local database');
    return data.state;
  }
  function save(state) {
    pending++; status('Saving to local database…');
    queue = queue.then(async () => {
      if (failed) throw new Error('Save paused. Export a backup, then reload to reconnect.');
      const response = await fetch(BusinessContext.apiUrl, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, revision, businessId: BusinessContext.current.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      revision = data.revision;
      status('Saved to local database');
    }).catch(err => {
      const firstFailure = !failed;
      failed = true;
      status(`NOT SAVED TO DATABASE: ${err.message} Browser backup retained.`);
      if (firstFailure) AppDialog.notify(`${err.message}\nYour browser backup is retained. Export a backup before reloading.`, 'error', 'Changes were not saved');
    }).finally(() => { pending--; });
  }
  window.addEventListener('beforeunload', event => { if (pending || failed) { event.preventDefault(); event.returnValue = ''; } });
  async function flush() {
    await queue;
    if (failed) throw new Error('Changes have not been saved. Export a backup before leaving.');
  }
  return { load, save, status, flush };
})();
