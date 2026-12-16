'use strict';
const AppUpdates = (() => {
  const bridge = window.ShopUpdates;
  const byId = id => document.getElementById(id);
  let started = false, state, dismissedVersion, actionPending = false;
  function render(next) {
    state = next;
    byId('settingsAppVersion').textContent = next.currentVersion ? `v${next.currentVersion}` : 'Unavailable';
    const offline = !navigator.onLine;
    const busy = actionPending || ['checking', 'downloading', 'installing'].includes(next.status);
    byId('settingsCheckUpdates').disabled = !next.supported || busy || offline;
    byId('settingsDownloadUpdate').hidden = !next.supported || next.status !== 'available';
    byId('settingsDownloadUpdate').disabled = busy || offline;
    byId('settingsInstallUpdate').hidden = !next.supported || next.status !== 'ready';
    byId('settingsInstallUpdate').disabled = busy || offline;
    byId('settingsUpdateStatus').textContent = offline && next.supported
      ? 'You are offline. Connect to the internet to update the app. Your shop still works normally.'
      : next.message + (next.status === 'downloading' ? ` ${next.progress || 0}%` : '');
    byId('settingsUpdateProgress').hidden = next.status !== 'downloading';
    byId('settingsUpdateProgress').value = next.progress || 0;
    byId('settingsUpdateChecked').textContent = next.lastChecked ? `Last checked: ${new Date(next.lastChecked).toLocaleString()}` : '';
    const available = ['available', 'ready'].includes(next.status) && next.latestVersion;
    byId('appUpdateNotice').hidden = !available || dismissedVersion === next.latestVersion;
    byId('appUpdateNoticeText').textContent = available
      ? `App update available: v${next.latestVersion}.${next.status === 'ready' ? ' Ready to install.' : ''}` : '';
  }
  async function action(method) {
    if (actionPending || !bridge || !navigator.onLine) return;
    actionPending = true;
    if (state) render(state);
    try { render(await bridge[method]()); }
    catch { if (state) state = { ...state, message: 'The update could not be completed. Please try again.' }; }
    finally { actionPending = false; if (state) render(state); }
  }
  byId('settingsCheckUpdates').addEventListener('click', () => action('check'));
  byId('settingsDownloadUpdate').addEventListener('click', () => action('download'));
  byId('settingsInstallUpdate').addEventListener('click', () => action('install'));
  byId('appUpdateView').addEventListener('click', () => {
    switchTab('settings');
    byId('appUpdateSettings').scrollIntoView({ behavior: 'smooth', block: 'center' });
    const target = state?.status === 'ready' ? 'settingsInstallUpdate' : 'settingsDownloadUpdate';
    byId(target).focus({ preventScroll: true });
  });
  byId('appUpdateDismiss').addEventListener('click', () => { dismissedVersion = state?.latestVersion; if (state) render(state); });
  window.addEventListener('offline', () => { if (state) render(state); });
  window.addEventListener('online', () => { if (state) render(state); if (started) void action('check'); });
  async function start() {
    if (started) return;
    started = true;
    try {
      if (bridge) {
        bridge.onStatus(render);
        render(await bridge.status());
      } else {
        const response = await fetch('/api/app-info', { signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error('Version unavailable');
        const info = await response.json();
        render({ currentVersion: info.version, supported: false, status: 'unsupported', message: 'Open the installed Windows desktop app to download and install updates.' });
      }
    } catch {
      byId('settingsAppVersion').textContent = 'Unavailable';
      byId('settingsUpdateStatus').textContent = 'Update information could not be loaded. Reopen the app to try again.';
    }
  }
  return { start };
})();
