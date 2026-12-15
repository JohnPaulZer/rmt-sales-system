'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createUpdater, isNewer, selectRelease } = require('../desktop/updater.cjs');
const bytes = Buffer.from('test installer content; never executed');
const hash = crypto.createHash('sha256').update(bytes).digest('hex');
function release(version = '1.4.0') {
  const name = `RickysMeatShop-Setup-${version}-x64.exe`;
  return { tag_name: `v${version}`, draft: false, prerelease: false, assets: [name, name + '.sha256'].map(filename => ({
    name: filename, state: 'uploaded', size: bytes.length, digest: filename === name ? `sha256:${hash}` : undefined,
    browser_download_url: `https://github.com/JohnPaulZer/rmt-sales-system/releases/download/v${version}/${filename}`
  })) };
}
function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rmt-updater-test-'));
  // This folder was allocated exclusively for this test, never an app data directory.
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const controls = { online: true, release: release(), requests: [], body: bytes, time: 1000000000000, status: 200 };
  const states = [];
  const updater = createUpdater({ version: '1.3.0', supported: true, directory, isOnline: () => controls.online,
    now: () => controls.time, onChange: state => states.push(state), fetchImpl: async (url, options) => {
      controls.requests.push(url);
      if (controls.error) throw controls.error;
      if (url.includes('api.github.com')) return new Response(JSON.stringify(controls.release), { status: controls.status });
      if (url.endsWith('.sha256')) return new Response(`${hash}  ${controls.release.assets[0].name}\r\n`);
      if (controls.redirect) return new Response(null, { status: 302, headers: { location: controls.redirect } });
      if (controls.interrupt) return new Response(new ReadableStream({ start(controller) {
        controller.enqueue(bytes.subarray(0, 2));
        controller.error(new TypeError('Connection dropped'));
      } }));
      return new Response(controls.body);
    } });
  return { updater, controls, directory, states };
}
test('numeric version ordering; stable releases only; installer assets restricted to this repository', () => {
  assert.equal(isNewer('v1.10.0', '1.9.9'), true);
  assert.equal(isNewer('1.3.0', '1.3.0'), false);
  assert.equal(isNewer('1.2.99', '1.3.0'), false);
  assert.equal(selectRelease({ ...release(), prerelease: true }, '1.3.0'), null);
  assert.equal(selectRelease({ ...release(), draft: true }, '1.3.0'), null);
  assert.throws(() => selectRelease({ ...release(), tag_name: 'v1.4.0-beta' }, '1.3.0'));
  assert.throws(() => selectRelease({ ...release(), assets: [] }, '1.3.0'), /not ready/);
  const malicious = release(); malicious.assets[0].browser_download_url = 'https://example.com/installer.exe';
  assert.throws(() => selectRelease(malicious, '1.3.0'), /address/);
});
test('offline checks never request the network; reconnect finds an update and ordinary checks are throttled', async t => {
  const { updater, controls } = fixture(t);
  controls.online = false;
  assert.equal((await updater.check()).status, 'offline');
  assert.equal(controls.requests.length, 0);
  controls.online = true;
  assert.equal((await updater.check()).status, 'available');
  await updater.check(); assert.equal(controls.requests.length, 1);
  controls.time += 3600001;
  controls.release = release('1.2.3');
  assert.equal((await updater.check()).status, 'current');
  assert.equal(updater.snapshot().latestVersion, null);
});
test('verified download reports progress, stays offline-safe, and detects local tampering before installation', async t => {
  const { updater, controls, states } = fixture(t);
  assert.equal((await updater.download()).status, 'ready');
  assert.ok(states.some(state => state.status === 'downloading' && state.progress === 100));
  controls.online = false;
  await assert.rejects(updater.installer(), /offline/);
  controls.online = true;
  const installer = await updater.installer();
  assert.equal(fs.readFileSync(installer.file, 'utf8'), bytes.toString());
  assert.equal('file' in updater.snapshot(), false);
  fs.appendFileSync(installer.file, 'tampered');
  await assert.rejects(updater.installer(), /changed/);
  assert.equal(fs.existsSync(installer.file), false);
});
test('a newer release published after download requires a fresh download', async t => {
  const { updater, controls } = fixture(t);
  await updater.download();
  controls.release = release('1.5.0');
  await assert.rejects(updater.installer(), /latest release has changed/);
  assert.equal(updater.snapshot().latestVersion, '1.5.0');
  assert.equal(updater.snapshot().status, 'available');
});
test('reconnecting clears an offline error even with an already downloaded update', async t => {
  const { updater, controls } = fixture(t);
  await updater.check(); await updater.download();
  controls.online = false;
  try { await updater.installer(); } catch (error) { updater.reportError(error); }
  assert.match(updater.snapshot().message, /offline/);
  controls.online = true;
  assert.match((await updater.check({ force: true })).message, /ready/);
});
test('checksum failures, truncated downloads, and disconnections clean up partial files and can retry', async t => {
  for (const failure of ['corrupt', 'truncated', 'interrupted']) {
    const { updater, controls, directory } = fixture(t);
    controls.body = failure === 'corrupt' ? Buffer.alloc(bytes.length) : bytes.subarray(0, 2);
    controls.interrupt = failure === 'interrupted';
    assert.equal((await updater.download()).status, 'available');
    assert.deepEqual(fs.readdirSync(directory), []);
    await assert.rejects(updater.installer(), /Download/);
    controls.body = bytes; controls.interrupt = false;
    assert.equal((await updater.download()).status, 'ready');
  }
});
test('untrusted redirects are rejected and no installer survives', async t => {
  const { updater, controls, directory } = fixture(t);
  controls.redirect = 'https://example.com/payload.exe';
  assert.match((await updater.download()).message, /untrusted/);
  assert.deepEqual(fs.readdirSync(directory), []);
});
test('network errors and missing releases remain retryable; rate limits do not cause request loops', async t => {
  const { updater, controls } = fixture(t);
  controls.error = new TypeError('fetch failed');
  assert.match((await updater.check()).message, /Cannot reach GitHub/);
  delete controls.error; controls.time += 60001; controls.status = 404;
  assert.match((await updater.check()).message, /No public release/);
  controls.time += 60001; controls.status = 429;
  assert.match((await updater.check()).message, /limiting/);
  const count = controls.requests.length;
  controls.time += 60001;
  await updater.check({ force: true }); await updater.download();
  assert.equal(controls.requests.length, count);
  controls.time += 3600001; controls.status = 200;
  assert.equal((await updater.check()).status, 'available');
});
test('concurrent checks share the active operation and source mode cannot update', async t => {
  const { updater, controls } = fixture(t);
  await Promise.all([updater.check(), updater.check(), updater.download()]);
  assert.equal(controls.requests.length, 1);
  const source = createUpdater({ version: '1.3.0', supported: false, isOnline: () => { throw new Error('Should not check'); } });
  assert.equal((await source.check()).status, 'unsupported');
  assert.equal((await source.download()).status, 'unsupported');
  await assert.rejects(source.installer(), /Download/);
});
