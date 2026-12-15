'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REPOSITORY = 'JohnPaulZer/rmt-sales-system';
const RELEASES_URL = `https://github.com/${REPOSITORY}/releases`;
const LATEST_URL = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const HOUR = 60 * 60 * 1000;
const MAX_INSTALLER = 1024 * 1024 * 1024;

function versionParts(value) {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);
  if (!match) throw new Error('The release has an unsupported version number.');
  const parts = match.slice(1).map(Number);
  if (!parts.every(Number.isSafeInteger)) throw new Error('Invalid release version.');
  return parts;
}
function isNewer(candidate, current) {
  const a = versionParts(candidate), b = versionParts(current);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
function selectRelease(release, current) {
  if (release.draft || release.prerelease) return null;
  const version = versionParts(release.tag_name).join('.');
  if (!isNewer(version, current)) return null;
  const name = `RickysMeatShop-Setup-${version}-x64.exe`;
  const asset = filename => {
    const matches = (release.assets || []).filter(item => item.name === filename && item.state === 'uploaded');
    if (matches.length !== 1) throw new Error('The new release is not ready yet. Its Windows installer and checksum must both be published.');
    const item = matches[0];
    const expected = `https://github.com/${REPOSITORY}/releases/download/${release.tag_name}/${filename}`;
    if (item.browser_download_url !== expected) throw new Error('The update download address could not be verified.');
    return item;
  };
  const installer = asset(name), checksum = asset(name + '.sha256');
  if (!Number.isSafeInteger(installer.size) || installer.size <= 0 || installer.size > MAX_INSTALLER) throw new Error('Invalid update download size.');
  return { version, name, installer, checksum };
}
function checksumFrom(text, name) {
  const match = /^([a-f\d]{64})\s+\*?([^\r\n]+)\s*$/i.exec(text.trim());
  if (!match || match[2].trim() !== name) throw new Error('The release checksum is invalid.');
  return match[1].toLowerCase();
}
async function hashFile(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
// Requests originate in the main process. The renderer never receives remote code or file paths.
async function request(url, { fetchImpl, signal }) {
  for (let redirects = 0; redirects <= 5; redirects++) {
    const address = new URL(url);
    if (address.protocol !== 'https:' || address.username || address.password || address.port ||
        !['api.github.com', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(address.hostname)) {
      throw new Error('The update server redirected to an untrusted address.');
    }
    const response = await fetchImpl(address.href, { redirect: 'manual', signal,
      headers: { 'User-Agent': 'RickysMeatShop-Updater', Accept: address.hostname === 'api.github.com' ? 'application/vnd.github+json' : 'application/octet-stream' } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new Error('The update server returned an invalid redirect.');
      url = new URL(location, address).href;
      continue;
    }
    return response;
  }
  throw new Error('The update server redirected too many times.');
}
async function readSmall(response, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error('The update server returned too much data.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
function createUpdater({ version, directory, supported, isOnline, fetchImpl = fetch, onChange = () => {}, now = Date.now }) {
  let release = null, downloaded = null, busy = false, controller = null, lastAttempt = null, retryAfter = 0, checkFailed = false;
  let state = { currentVersion: version, supported, releasesUrl: RELEASES_URL, status: supported ? 'idle' : 'unsupported',
    latestVersion: null, progress: null, lastChecked: null,
    message: supported ? 'Connect to the internet to check for app updates.' : 'App updates are available in the installed Windows desktop app.' };
  const snapshot = () => ({ ...state });
  const publish = changes => { state = { ...state, ...changes }; onChange(snapshot()); return snapshot(); };
  const online = () => { if (!isOnline()) throw new Error('You are offline. Connect to the internet to update the app.'); };
  const fail = error => {
    checkFailed = true;
    if (!isOnline()) lastAttempt = null;
    return publish({ status: downloaded ? 'ready' : release ? 'available' : 'error', progress: null,
      message: ['TypeError', 'TimeoutError', 'AbortError'].includes(error.name)
        ? 'Cannot reach GitHub. Check your internet connection and try again. Your shop still works offline.' : error.message });
  };
  async function latest() {
    online();
    const response = await request(LATEST_URL, { fetchImpl, signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      await response.body?.cancel();
      if ([403, 429].includes(response.status)) {
        const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
        const retry = Number(response.headers.get('retry-after')) * 1000;
        retryAfter = Math.max(now() + 60000, reset || now() + (retry || HOUR));
        throw new Error('GitHub is temporarily limiting update checks. Please try again later.');
      }
      if (response.status === 404) throw new Error('No public release is available on GitHub yet. Please try again later.');
      throw new Error('GitHub could not check for updates. Please try again later.');
    }
    return selectRelease(JSON.parse(await readSmall(response, 1024 * 1024)), version);
  }
  function forgetDownload() {
    if (!downloaded) return;
    try { fs.unlinkSync(downloaded.file); fs.rmdirSync(path.dirname(downloaded.file)); } catch { /* Cached installers can be removed later. */ }
    downloaded = null;
  }
  async function check({ force = false } = {}) {
    if (!supported || busy) return snapshot();
    if (!isOnline()) {
      lastAttempt = null;
      return publish({ status: downloaded ? 'ready' : release ? 'available' : 'offline', message: 'You are offline. Connect to the internet to check for updates. Your shop still works normally.' });
    }
    if (now() < retryAfter) return snapshot();
    const delay = checkFailed || state.status === 'error' || state.status === 'offline' ? 60000 : HOUR;
    if (lastAttempt !== null && now() - lastAttempt < (force ? 10000 : delay)) return snapshot();
    busy = true; lastAttempt = now();
    publish({ status: 'checking', message: 'Checking GitHub for a new release...' });
    try {
      release = await latest();
      checkFailed = false;
      if (!release || downloaded?.version !== release.version) forgetDownload();
      return publish({ status: downloaded ? 'ready' : release ? 'available' : 'current', latestVersion: release?.version || null,
        lastChecked: new Date(now()).toISOString(), progress: null,
        message: downloaded ? `Version ${release.version} is ready. Restart to install it.` : release ? `Version ${release.version} is available.` : 'You have the latest release.' });
    } catch (error) { return fail(error); }
    finally { busy = false; }
  }
  async function download() {
    if (!supported || busy || downloaded) return snapshot();
    if (now() < retryAfter) return snapshot();
    busy = true;
    let folder, file, stallTimer;
    try {
      publish({ status: 'checking', message: 'Checking the latest release before downloading...' });
      release = await latest();
      if (!release) return publish({ status: 'current', latestVersion: null, message: 'You have the latest release.' });
      publish({ status: 'downloading', latestVersion: release.version, progress: 0, message: `Downloading version ${release.version}...` });
      controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30 * 60 * 1000)]);
      const sums = await request(release.checksum.browser_download_url, { fetchImpl, signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
      if (!sums.ok) { await sums.body?.cancel(); throw new Error('The update checksum could not be downloaded. Try again when connected to the internet.'); }
      const hash = checksumFrom(await readSmall(sums, 4096), release.name);
      if (release.installer.digest && release.installer.digest !== `sha256:${hash}`) throw new Error('GitHub and the release checksum do not match. The update was cancelled.');
      fs.mkdirSync(directory, { recursive: true });
      folder = fs.mkdtempSync(path.join(directory, 'download-'));
      file = path.join(folder, release.name);
      const resetStall = () => { clearTimeout(stallTimer); stallTimer = setTimeout(() => controller.abort(), 30000); };
      resetStall();
      const response = await request(release.installer.browser_download_url, { fetchImpl, signal });
      if (!response.ok) { await response.body?.cancel(); throw new Error('The installer could not be downloaded. Please try again.'); }
      const handle = await fs.promises.open(file + '.part', 'wx');
      const digest = crypto.createHash('sha256');
      let size = 0, progress = -1;
      try {
        for await (const chunk of response.body) {
          resetStall();
          online();
          size += chunk.length;
          if (size > release.installer.size) throw new Error('The update download size did not match. Please try again.');
          digest.update(chunk);
          await handle.writeFile(chunk);
          const percent = Math.floor(size * 100 / release.installer.size);
          if (percent !== progress) { progress = percent; publish({ progress }); }
        }
      } finally { await handle.close(); }
      if (size !== release.installer.size || digest.digest('hex') !== hash) throw new Error('Update verification failed. The download was removed; please try again.');
      await fs.promises.rename(file + '.part', file);
      downloaded = { file, hash, version: release.version };
      return publish({ status: 'ready', progress: 100, message: `Version ${release.version} is ready. Restart to install it.` });
    } catch (error) {
      if (file) { await fs.promises.unlink(file + '.part').catch(() => {}); await fs.promises.unlink(file).catch(() => {}); }
      if (folder) await fs.promises.rmdir(folder).catch(() => {});
      return fail(error);
    } finally { clearTimeout(stallTimer); controller = null; busy = false; }
  }
  async function installer() {
    if (!supported || busy || !downloaded) throw new Error('Download the app update first.');
    if (now() < retryAfter) throw new Error('GitHub is temporarily limiting update checks. Please try again later.');
    busy = true;
    try {
      const newest = await latest();
      if (!newest || newest.version !== downloaded.version) {
        forgetDownload(); release = newest;
        publish({ status: newest ? 'available' : 'current', latestVersion: newest?.version || null });
        throw new Error('The latest release has changed. Check for updates and download it again.');
      }
      if ((newest.installer.digest && newest.installer.digest !== `sha256:${downloaded.hash}`) || await hashFile(downloaded.file) !== downloaded.hash) {
        forgetDownload();
        throw new Error('The downloaded installer changed. Download the update again.');
      }
      return { ...downloaded };
    } finally { busy = false; }
  }
  return { snapshot, check, download, installer, reportError: fail, cancel: () => controller?.abort() };
}
module.exports = { createUpdater, isNewer, selectRelease, checksumFrom, RELEASES_URL };
