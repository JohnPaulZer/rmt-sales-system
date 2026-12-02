'use strict';
const LocalDatabase = (() => {
  let revision = 0, queue = Promise.resolve(), failed = false, pending = 0;
  const status = text => { document.getElementById('databaseStatus').textContent = text; };
  async function load() {
    const response = await fetch('/api/state');
    if (!response.ok) throw new Error('Cannot connect to the local database.');
    const data = await response.json(); revision = data.revision;
    status('Connected to local MongoDB');
    return data.state;
  }
  function save(state) {
    pending++; status('Saving to local MongoDB…');
    queue = queue.then(async () => {
      if (failed) throw new Error('Save paused. Export a backup, then reload to reconnect.');
      const response = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, revision }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      revision = data.revision;
      status('Saved to local MongoDB');
    }).catch(err => { failed = true; status(`NOT SAVED TO MONGODB: ${err.message} Browser backup retained.`); }).finally(() => { pending--; });
  }
  window.addEventListener('beforeunload', event => { if (pending || failed) { event.preventDefault(); event.returnValue = ''; } });
  return { load, save, status };
})();
