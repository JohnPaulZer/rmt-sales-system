'use strict';
const { app, BrowserWindow, dialog, Menu, session } = require('electron');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const run = promisify(execFile);
const root = app.isPackaged ? path.dirname(process.execPath) : path.resolve(__dirname, '..');
// The developer's shortcut continues using the original MongoDB account and records.
const source = !app.isPackaged && process.argv.includes('--source');
const data = source ? path.join(root, '.local') : path.resolve(process.env.RMT_DESKTOP_DATA_DIR || path.join(process.env.LOCALAPPDATA, 'RickysMeatShop', 'data'));
const port = Number(source ? process.env.PORT || 3000 : process.env.RMT_DESKTOP_PORT || 3210);
const base = `http://127.0.0.1:${port}`;
const instance = crypto.createHash('sha256').update(data.toLowerCase()).digest('hex').slice(0, 24).toUpperCase();
const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
fs.mkdirSync(data, { recursive: true });
app.setPath('userData', path.join(data, 'desktop-profile'));
app.setAppUserModelId('RickysMeatShop.Desktop');
let window, server, stopping = false, closing = false, downloads = 0;
const ps = (script, args = []) => run(powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, script), ...args], { windowsHide: true, cwd: root, env: { ...process.env, RMT_DESKTOP_DATA_DIR: data } });
const health = async () => {
  try { return await (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1000) })).json(); }
  catch { return null; }
};
async function startServer() {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid desktop port.');
  if (source) {
    await ps('start-local.ps1', ['-Background', '-NoBrowser']);
    const status = await health();
    if (!status?.ready || status.app !== 'rmt-sales' || status.storage !== 'mongodb') throw new Error('The original sales database could not start.');
    return true;
  }
  if (await health()) throw new Error('The desktop port is already in use. Close the previous version using Start menu > Ricky\'s Meat Shop > Stop Ricky\'s Meat Shop, then try again.');
  const auth = path.join(data, 'auth.json');
  if (!fs.existsSync(auth)) {
    await ps('desktop/setup-account.ps1');
    if (!fs.existsSync(auth)) return false; // First-time setup was cancelled.
  }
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
    if (window && !stopping) dialog.showMessageBox(window, { type: 'error', title: 'Database stopped', message: 'The local database stopped unexpectedly. Export a backup of any unsaved changes, then reopen the app.' });
  });
  for (let attempt = 0; attempt < 80; attempt++) {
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
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  await new Promise(resolve => {
    const timer = setTimeout(() => server.kill(), 5000);
    server.once('exit', () => { clearTimeout(timer); resolve(); });
    if (server.connected) server.send('shutdown', () => {});
    else server.kill();
  });
}
async function closeWindow() {
  if (closing) return;
  closing = true;
  try {
    if (downloads) throw new Error('A backup is still being saved. Wait for it to finish before closing.');
    // Wait for stock/sales writes and any account/preferences request already in flight.
    await window.webContents.executeJavaScript(`(async () => {
      if (typeof LocalDatabase !== 'undefined') await LocalDatabase.flush();
      if (typeof AppSettings !== 'undefined') await AppSettings.flush();
    })()`);
    const cartOpen = await window.webContents.executeJavaScript("typeof cart !== 'undefined' && cart.length > 0");
    if (cartOpen) {
      const answer = await dialog.showMessageBox(window, { type: 'question', buttons: ['Keep working', 'Discard cart and close'], defaultId: 0, cancelId: 0, title: 'Unfinished sale', message: 'The current cart has not been completed. Close without completing this sale?' });
      if (answer.response !== 1) return;
    }
    await window.webContents.executeJavaScript("fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {})");
    await stopServer();
    window.destroy();
    app.quit();
  } catch (error) {
    const answer = await dialog.showMessageBox(window, { type: 'warning', title: 'Changes may not be saved', message: error.message, detail: 'Keep working to save your changes or export a backup. Closing now may lose unsaved changes.', buttons: ['Keep working', 'Close without saving'], defaultId: 0, cancelId: 0 });
    if (answer.response === 1) { await stopServer(); window.destroy(); app.quit(); }
  } finally { closing = false; }
}
function openWindow() {
  Menu.setApplicationMenu(null);
  const localSession = session.defaultSession;
  localSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  localSession.setPermissionCheckHandler(() => false);
  // No remote pages, file URLs, popups, or privileged renderer APIs.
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
    icon: path.join(root, 'assets', 'icon.ico'), backgroundColor: '#fafaf9', show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, devTools: !app.isPackaged }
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
  window.once('ready-to-show', () => { window.show(); window.focus(); });
  window.on('close', event => { event.preventDefault(); void closeWindow(); });
  return window.loadURL(base);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    if (!await startServer()) { app.quit(); return; }
    await openWindow();
  }).catch(async error => {
    dialog.showErrorBox("Ricky's Meat Shop - startup problem", error.message);
    await stopServer();
    app.exit(1);
  });
}
