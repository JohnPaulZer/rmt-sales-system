'use strict';
const LocalDatabase = (() => {
  let revision = 0, queue = Promise.resolve(), failed = false, pending = 0;
  const status = text => { document.getElementById('databaseStatus').textContent = text; };
  async function load() {
    const response = await fetch('/api/state', { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(response.status === 401 ? 'Please log in to access the sales system.' : 'Cannot connect to the local database. Please try again.');
    const data = await response.json(); revision = data.revision;
    status('Connected to local database');
    return data.state;
  }
  function save(state) {
    pending++; status('Saving to local database…');
    queue = queue.then(async () => {
      if (failed) throw new Error('Save paused. Export a backup, then reload to reconnect.');
      const response = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, revision }) });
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
