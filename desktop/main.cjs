'use strict';
const { app, BrowserWindow, dialog, Menu, session, ipcMain, net } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const runScript = require('./run-script.cjs');
const { createUpdater } = require('./updater.cjs');
const root = app.isPackaged ? path.dirname(process.execPath) : path.resolve(__dirname, '..');
// The developer's shortcut continues using the original MongoDB account and records.
const source = !app.isPackaged && process.argv.includes('--source');
const data = source ? path.join(root, '.local') : path.resolve(process.env.RMT_DESKTOP_DATA_DIR || path.join(process.env.LOCALAPPDATA, 'RickysMeatShop', 'data'));
const port = Number(source ? process.env.PORT || 3000 : process.env.RMT_DESKTOP_PORT || 3210);
const base = `http://127.0.0.1:${port}`;
const instance = crypto.createHash('sha256').update(data.toLowerCase()).digest('hex').slice(0, 24).toUpperCase();
fs.mkdirSync(data, { recursive: true });
app.setPath('userData', path.join(data, 'desktop-profile'));
app.setAppUserModelId('RickysMeatShop.Desktop');
let window, server, stopping = false, closing = false, downloads = 0, appLoaded = false;
let updateTimer, applyingUpdate = false;
const updater = createUpdater({
  version: app.getVersion(), directory: path.join(data, 'updates'),
  supported: app.isPackaged && process.platform === 'win32' && process.arch === 'x64',
  isOnline: () => net.isOnline(),
  fetchImpl: (...args) => fetch(...args),
  onChange: state => {
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send('updates:status', state);
  }
});
const startup = new AbortController();
const log = message => {
  try { fs.appendFileSync(path.join(data, 'desktop.log'), `${new Date().toISOString()} ${message}\n`); }
  catch { /* A logging failure must not hide the window. */ }
};
const ps = (script, options = {}) => runScript(root, data, script, { ...options, signal: startup.signal });
async function within(promise, milliseconds, message) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
    })]);
  } finally { clearTimeout(timer); }
}
const health = async () => {
  try { return await (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1000) })).json(); }
  catch { return null; }
};
async function startServer() {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid desktop port.');
  if (source) {
    log('Starting source database launcher');
    await ps('start-local.ps1', { args: ['-Background', '-NoBrowser'] });
    const status = await health();
    if (!status?.ready || status.app !== 'rmt-sales' || status.storage !== 'mongodb') throw new Error('The original sales database could not start.');
    return true;
  }
  if (await health()) throw new Error('The desktop port is already in use. Close the previous version using Start menu > Ricky\'s Meat Shop > Stop Ricky\'s Meat Shop, then try again.');
  const auth = path.join(data, 'auth.json');
  if (!fs.existsSync(auth)) {
    log('Waiting for first-time account setup');
    await showStatus('Set up your shop account', 'Choose your username and password in the first-time setup window.');
    await ps('desktop/setup-account.ps1', { timeout: 0 }); // Allow time for the user to choose credentials.
    if (!fs.existsSync(auth)) return false; // First-time setup was cancelled.
  }
  if (stopping) return false;
  const runtime = path.join(root, 'runtime', 'node.exe');
  if (!fs.existsSync(runtime)) throw new Error('The bundled runtime is missing. Reinstall Ricky\'s Meat Shop.');
  const out = fs.openSync(path.join(data, 'server.log'), 'a');
  const err = fs.openSync(path.join(data, 'server-error.log'), 'a');
  try {
    server = spawn(runtime, [path.join(root, 'server.js')], {
      cwd: root, windowsHide: true, stdio: ['ignore', out, err, 'ipc'],
      env: { ...process.env, PORT: String(port), RMT_STORAGE: 'sqlite', RMT_DATA_DIR: data, RMT_AUTH_FILE: auth, RMT_INSTANCE: instance }
    });
  } finally { fs.closeSync(out); fs.closeSync(err); }
  let failure;
  server.on('error', error => { failure = error; });
  server.on('exit', () => {
    if (appLoaded && window && !stopping) dialog.showMessageBox(window, { type: 'error', title: 'Database stopped', message: 'The local database stopped unexpectedly. Export a backup of any unsaved changes, then reopen the app.' });
  });
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (stopping) return false;
    if (failure) throw failure;
    if (server.exitCode !== null) throw new Error(`The database could not start. See ${path.join(data, 'server-error.log')}`);
    const status = await health();
    if (status?.ready && status.instance === instance && status.storage === 'sqlite') return true;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Startup timed out. See ${path.join(data, 'server-error.log')}`);
}
async function stopServer() {
  stopping = true;
  startup.abort();
  if (!server?.pid || server.exitCode !== null || server.signalCode !== null) return;
  await new Promise(resolve => {
    const timer = setTimeout(() => server.kill(), 5000);
    server.once('exit', () => { clearTimeout(timer); resolve(); });
    if (server.connected) server.send('shutdown', () => {});
    else server.kill();
  });
}
async function launchUpdate(installer) {
  const directory = path.dirname(installer.file);
  const helper = path.join(directory, 'install-update.ps1');
  const requestFile = path.join(directory, `install-${crypto.randomUUID()}.json`);
  fs.copyFileSync(path.join(root, 'desktop', 'install-update.ps1'), helper);
  fs.writeFileSync(requestFile, JSON.stringify({ pid: process.pid, installer: installer.file, sha256: installer.hash,
    installDir: root, log: path.join(data, 'updates', 'install.log') }));
  // Detached PowerShell can exit without executing -File. A direct child
  // also dies with Electron. Let PowerShell start an independent worker,
  // then authorize only the worker that confirmed it can wait for our exit.
  try {
    await runScript(directory, data, 'install-update.ps1', { args: ['-RequestFile', requestFile, '-Launch'], timeout: 35000 });
    fs.renameSync(requestFile + '.ready', requestFile + '.install');
    log('Update helper ready. Closing for installation.');
  } catch (error) {
    log(`Update helper startup failed: ${error.message}`);
    throw new Error(`Could not start the update. Your shop is still open. Try again or run the downloaded installer manually after closing the app: ${installer.file}`);
  }
}
function showInstallProgress(message) {
  window.webContents.send('updates:status', { ...updater.snapshot(), status: 'installing', message });
}
async function closeWindow(installer = null) {
  if (closing) return;
  closing = true;
  try {
    if (!appLoaded) {
      await stopServer();
      window.destroy();
      app.quit();
      return;
    }
    if (downloads) throw new Error('A backup is still being saved. Wait for it to finish before closing.');
    // Wait for stock/sales writes and any account/preferences request already in flight.
    await window.webContents.executeJavaScript(`(async () => {
      if (typeof LocalDatabase !== 'undefined') await LocalDatabase.flush();
      if (typeof AppSettings !== 'undefined') await AppSettings.flush();
    })()`);
    const cartOpen = await window.webContents.executeJavaScript("typeof cart !== 'undefined' && cart.length > 0");
    if (cartOpen) {
      if (installer) throw new Error('Finish or clear the current sale before installing the update.');
      const answer = await dialog.showMessageBox(window, { type: 'question', buttons: ['Keep working', 'Discard cart and close'], defaultId: 0, cancelId: 0, title: 'Unfinished sale', message: 'The current cart has not been completed. Close without completing this sale?' });
      if (answer.response !== 1) return;
    }
    if (installer) {
      showInstallProgress('Starting the Windows installer. The shop will close and reopen automatically.');
      await launchUpdate(installer);
    }
    await window.webContents.executeJavaScript("fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {})");
    await stopServer();
    window.destroy();
    app.quit();
  } catch (error) {
    if (installer) { updater.reportError(error); return; }
    const answer = await dialog.showMessageBox(window, { type: 'warning', title: 'Changes may not be saved', message: error.message, detail: 'Keep working to save your changes or export a backup. Closing now may lose unsaved changes.', buttons: ['Keep working', 'Close without saving'], defaultId: 0, cancelId: 0 });
    if (answer.response === 1) { await stopServer(); window.destroy(); app.quit(); }
  } finally { closing = false; }
}
function registerUpdates() {
  const handle = (channel, action) => ipcMain.handle(channel, (event) => {
    const frame = event.senderFrame;
    if (!window || event.sender !== window.webContents || !frame || frame !== event.sender.mainFrame) throw new Error('Update request denied.');
    const url = new URL(frame.url);
    if (url.origin !== base || !['/', '/sales.html'].includes(url.pathname)) throw new Error('Update request denied.');
    return action();
  });
  handle('updates:status', () => updater.snapshot());
  handle('updates:check', () => updater.check({ force: true }));
  handle('updates:download', () => updater.download());
  handle('updates:install', async () => {
    if (applyingUpdate || closing || !appLoaded) return updater.snapshot();
    applyingUpdate = true;
    try {
      const answer = await dialog.showMessageBox(window, { type: 'question', title: 'Install app update',
        message: 'Restart and install the new version?', detail: 'Your saved inventory, sales and login details will be kept. The app will reopen when installation finishes.',
        buttons: ['Keep working', 'Restart and install'], defaultId: 0, cancelId: 0 });
      if (answer.response !== 1) return updater.snapshot();
      // Prevent new writes while validating the update and flushing existing writes.
      showInstallProgress('Verifying the download and saving your changes…');
      await window.webContents.executeJavaScript("document.getElementById('salesSystem').inert = true");
      const installer = await updater.installer();
      await closeWindow(installer);
    } catch (error) { updater.reportError(error); }
    finally {
      applyingUpdate = false;
      if (window && !window.isDestroyed()) await window.webContents.executeJavaScript("document.getElementById('salesSystem').inert = document.getElementById('salesSystem').hidden").catch(() => {});
    }
    return updater.snapshot();
  });
}
function showWindow() {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
function showStatus(title, message) {
  const escape = value => value.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
  return within(window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html>
    <html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Ricky's Meat Shop</title>
    <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fafaf9;color:#292524;font:18px 'Segoe UI',sans-serif}main{max-width:600px;padding:48px}h1{font-size:28px}p{line-height:1.6;overflow-wrap:anywhere}</style></head>
    <body><main><p>Ricky's Meat Shop</p><h1>${escape(title)}</h1><p>${escape(message)}</p></main></body></html>`)),
    30000, 'The startup window could not load. Please close and reopen the app.');
}
function openWindow() {
  Menu.setApplicationMenu(null);
  const localSession = session.defaultSession;
  localSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  localSession.setPermissionCheckHandler(() => false);
  // No remote pages, file URLs or popups. Only the narrow updater bridge is exposed.
  localSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url;
    callback({ cancel: !(url.startsWith(base + '/') || url.startsWith('blob:' + base + '/') || url.startsWith('data:')) });
  });
  localSession.webRequest.onHeadersReceived((details, callback) => callback({ responseHeaders: {
    ...details.responseHeaders,
    'Content-Security-Policy': ["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'self'"]
  } }));
  localSession.on('will-download', (_event, item) => {
    downloads++;
    item.setSaveDialogOptions({ title: 'Save shop backup', defaultPath: path.join(app.getPath('downloads'), path.basename(item.getFilename())) });
    item.once('done', (_event, state) => {
      downloads--;
      if (state === 'interrupted' && window && !window.isDestroyed()) dialog.showMessageBox(window, { type: 'error', message: 'The backup could not be saved. Please export it again.' });
    });
  });
  window = new BrowserWindow({
    title: "Ricky's Meat Shop", width: 1440, height: 940, minWidth: 1000, minHeight: 680,
    icon: path.join(root, 'assets', 'icon.ico'), backgroundColor: '#fafaf9', show: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, devTools: !app.isPackaged }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    // Logout uses /?signed-out=1 to return straight to login. Validate the
    // document's origin/path while allowing its query string and fragment.
    try {
      const destination = new URL(url);
      if (destination.origin === base && ['/', '/sales.html'].includes(destination.pathname)) return;
    } catch { /* Invalid addresses must not leave the app. */ }
    event.preventDefault();
  });
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.webContents.on('render-process-gone', (_event, details) => {
    log(`Window renderer stopped: ${details.reason}`);
    if (!stopping) void dialog.showMessageBox(window, { type: 'error', title: 'App window stopped', message: 'The app window stopped responding. Close and reopen the app.', detail: `Reason: ${details.reason}` });
  });
  window.on('close', event => { event.preventDefault(); if (!applyingUpdate) void closeWindow(); });
  showWindow();
  return showStatus('Opening your shop...', 'Starting the local database. Your login screen will appear here shortly.');
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showWindow);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { clearInterval(updateTimer); updater.cancel(); });
  app.whenReady().then(async () => {
    registerUpdates();
    log(`Starting ${source ? 'source' : 'installed'} app`);
    await openWindow();
    if (stopping) return;
    if (!await startServer()) { await stopServer(); app.exit(0); return; }
    if (stopping) return;
    log('Database ready; loading app');
    await within(window.loadURL(base), 30000, 'The login screen took too long to load. Close and reopen the app.');
    appLoaded = true;
    showWindow();
    log('App window ready');
    void updater.check();
    updateTimer = setInterval(() => { void updater.check(); }, 60000);
    updateTimer.unref();
  }).catch(async error => {
    if (stopping) return;
    log(`Startup failed: ${error.stack || error.message}`);
    await stopServer();
    showWindow();
    if (window && !window.isDestroyed()) {
      await showStatus('Unable to open your shop', `${error.message} Close this window and try again. Startup details: ${path.join(data, 'desktop.log')}`).catch(() => {});
      await dialog.showMessageBox(window, { type: 'error', title: "Ricky's Meat Shop - startup problem", message: error.message });
    } else dialog.showErrorBox("Ricky's Meat Shop - startup problem", error.message);
    app.exit(1);
  });
}
