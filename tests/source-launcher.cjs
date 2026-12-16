'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const runScript = require('../desktop/run-script.cjs');
(async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rmt source launcher-')));
  const base = 'http://127.0.0.1:3078';
  const env = { ...process.env, PORT: '3078', MONGODB_URI: 'mongodb://unused-test-only' };
  process.env.PORT = env.PORT; process.env.MONGODB_URI = env.MONGODB_URI;
  let legacy, foreign;
  const fixture = `const http = require('node:http');
const server = http.createServer((req, res) => {
  if (req.url === '/sales.html') { res.setHeader('Content-Type', 'text/html'); res.end("<title>Ricky's Meat Shop | Inventory &amp; Sales</title>"); return; }
  if (req.url === '/stop') { res.end('stopped'); server.close(); return; }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ app: 'rmt-sales', ready: true, storage: 'mongodb', pid: process.pid,
    ...(process.env.LEGACY_SERVER ? {} : { version: '2.0.1', businessState: true }) }));
}); server.listen(Number(process.env.PORT), '127.0.0.1', () => console.log('ready'));`;
  const launch = async () => {
    try { return await runScript(root, root, 'start-local.ps1', { args: ['-Background', '-NoBrowser'], timeout: 45000 }); }
    catch (error) {
      const failure = path.join(root, '.local/launcher-error.log');
      throw new Error(fs.existsSync(failure) ? fs.readFileSync(failure, 'utf8') : error.message);
    }
  };
  try {
    fs.copyFileSync(path.join(__dirname, '../start-local.ps1'), path.join(root, 'start-local.ps1'));
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '2.0.1' }));
    fs.writeFileSync(path.join(root, 'server.js'), fixture);
    for (const name of ['express', 'mongodb']) {
      const directory = path.join(root, 'node_modules', name); fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, 'package.json'), '{}');
    }
    legacy = spawn(process.execPath, [path.join(root, 'server.js')], { env: { ...env, LEGACY_SERVER: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    await once(legacy.stdout, 'data');
    assert.equal((await (await fetch(base + '/api/health')).json()).version, undefined);
    await launch();
    const fresh = await (await fetch(base + '/api/health')).json();
    assert.equal(fresh.version, '2.0.1'); assert.equal(fresh.businessState, true);
    assert.notEqual(fresh.pid, legacy.pid);
    await launch();
    assert.equal((await (await fetch(base + '/api/health')).json()).pid, fresh.pid, 'A compatible server is reused');
    await fetch(base + '/stop');
    const other = path.join(root, 'foreign'); fs.mkdirSync(other);
    fs.writeFileSync(path.join(other, 'server.js'), fixture);
    foreign = spawn(process.execPath, [path.join(other, 'server.js')], { env: { ...env, LEGACY_SERVER: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    await once(foreign.stdout, 'data');
    await assert.rejects(launch(), /Another application owns/);
    assert.equal((await (await fetch(base + '/api/health')).json()).pid, foreign.pid, 'An unrelated server must not be stopped');
    console.log('PASS: a legacy source server is replaced, the updated server is reused, and another workspace is left running. No shop data accessed.');
  } finally {
    await fetch(base + '/stop').catch(() => {});
    for (const child of [legacy, foreign]) if (child && child.exitCode === null) { const ended = once(child, 'exit'); child.kill(); await ended; }
    assert.ok(root.startsWith(path.join(fs.realpathSync(os.tmpdir()), 'rmt source launcher-')));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
