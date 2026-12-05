'use strict';
const AppSettings = (() => {
  let lowStockThreshold = 10, revision = 0;
  const accountFields = document.getElementById('accountSettingsFields');
  const inventoryFields = document.getElementById('inventorySettingsFields');
  const pendingWrites = new Set();
  function request(url, method = 'GET', body) {
    const operation = (async () => {
    const response = await fetch(url, { method, signal: AbortSignal.timeout(15000), ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The request could not be completed. Please try again.');
    return data;
    })();
    if (method === 'GET') return operation;
    const tracked = operation.finally(() => pendingWrites.delete(tracked));
    pendingWrites.add(tracked);
    return tracked;
  }
  function message(id, text, error = false, notify = true) {
    const element = document.getElementById(id);
    element.textContent = text;
    element.className = `text-sm ${error ? 'text-rose-700' : 'text-stone-700'}`;
    if (notify && text) AppDialog.notify(text, error ? 'error' : 'success');
  }
  async function load() {
    accountFields.disabled = true; inventoryFields.disabled = true;
    document.getElementById('settingsLoadError').textContent = '';
    try {
      const [data, session] = await Promise.all([request('/api/settings'), request('/api/auth/session')]);
      if (!session.authenticated) throw new Error('Please log in again to manage settings.');
      lowStockThreshold = data.settings.lowStockThreshold; revision = data.revision;
      document.getElementById('settingsLowStock').value = lowStockThreshold;
      document.getElementById('settingsUsername').value = session.username;
      accountFields.disabled = false; inventoryFields.disabled = false;
    } catch (err) {
      document.getElementById('settingsLoadError').textContent = 'Settings could not be loaded. ' + err.message;
      AppDialog.notify('Settings could not be loaded. ' + err.message, 'error');
    }
  }
  document.getElementById('accountSettingsForm').addEventListener('submit', async event => {
    event.preventDefault();
    const username = document.getElementById('settingsUsername').value.trim();
    const currentPassword = document.getElementById('settingsCurrentPassword').value;
    const newPassword = document.getElementById('settingsNewPassword').value;
    const confirmPassword = document.getElementById('settingsConfirmPassword').value;
    if (!username) { message('accountSettingsMessage', 'Enter a username.', true); return; }
    if (newPassword !== confirmPassword) { message('accountSettingsMessage', 'The new passwords do not match.', true); return; }
    accountFields.disabled = true;
    message('accountSettingsMessage', 'Saving login details...', false, false);
    try {
      await LocalDatabase.flush();
      const result = await request('/api/auth/account', 'POST', { username, currentPassword, newPassword, confirmPassword });
      document.getElementById('settingsUsername').value = result.username;
      for (const id of ['settingsCurrentPassword', 'settingsNewPassword', 'settingsConfirmPassword']) document.getElementById(id).value = '';
      message('accountSettingsMessage', 'Login details updated. Use your updated details the next time you log in.');
    } catch (err) { message('accountSettingsMessage', err.message, true); }
    finally { accountFields.disabled = false; }
  });
  document.getElementById('inventorySettingsForm').addEventListener('submit', async event => {
    event.preventDefault();
    inventoryFields.disabled = true;
    message('inventorySettingsMessage', 'Saving preferences...', false, false);
    try {
      const value = Number(document.getElementById('settingsLowStock').value);
      const data = await request('/api/settings', 'PUT', { settings: { lowStockThreshold: value }, revision });
      lowStockThreshold = data.settings.lowStockThreshold; revision = data.revision;
      if (!document.getElementById('inputName').value && !document.getElementById('editItemId').value) document.getElementById('inputLowThreshold').value = lowStockThreshold;
      message('inventorySettingsMessage', 'Preferences saved. New products will use this alert threshold.');
    } catch (err) { message('inventorySettingsMessage', err.message, true); }
    finally { inventoryFields.disabled = false; }
  });
  document.getElementById('reloadSettings').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    await load();
    message('inventorySettingsMessage', '');
    document.getElementById('reloadSettings').disabled = false;
  });
  document.getElementById('settingsExportBackup').addEventListener('click', () => exportToExcel());
  document.getElementById('settingsImportBackup').addEventListener('click', () => switchTab('import'));
  document.getElementById('settingsCheckConnection').addEventListener('click', async event => {
    const button = event.currentTarget; button.disabled = true;
    message('settingsConnectionMessage', 'Checking connection...', false, false);
    try {
      const result = await request('/api/health');
      if (!result.ready) throw new Error('The database is unavailable.');
      message('settingsConnectionMessage', 'Database connected.');
    } catch (err) { message('settingsConnectionMessage', err.message, true); }
    finally { button.disabled = false; }
  });
  return { load, flush: () => Promise.all([...pendingWrites]), get defaultLowStockThreshold() { return lowStockThreshold; } };
})();
