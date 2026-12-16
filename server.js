'use strict';
const express = require('express');
const { createStorage } = require('./storage');
const path = require('node:path');
const { installAuth } = require('./auth');
const app = express();
const port = Number(process.env.PORT || 3000);
const client = createStorage();
const businesses = require('./js/businesses');
const version = require('./package.json').version;
app.use((req, res, next) => {
  const allowed = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  if (!allowed.has(req.headers.host)) return res.sendStatus(403);
  if (req.headers.origin && ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(req.headers.origin)) return res.sendStatus(403);
  res.set('Cache-Control', 'no-store'); next();
});
app.use(express.json({ limit: '8mb' }));
const requireLogin = installAuth(app);
require('./settings')(app, client, requireLogin);
app.get('/api/app-info', requireLogin, (_req, res) => res.json({ version: require('./package.json').version }));
app.get('/api/health', async (req, res) => {
  try {
    await client.db().command({ ping: 1 });
    res.json({ app: 'rmt-sales', ready: true, version, businessState: true, storage: process.env.RMT_STORAGE === 'sqlite' ? 'sqlite' : 'mongodb', instance: process.env.RMT_INSTANCE || null });
  } catch { res.status(503).json({ app: 'rmt-sales', ready: false }); }
});
const stateRoutes = ['/api/state', '/api/business-state'];
app.use(stateRoutes, requireLogin);
app.use(stateRoutes, (req, res, next) => {
  const id = req.query.business === undefined ? 'meatshop' : req.query.business;
  if (typeof id !== 'string' || !Object.hasOwn(businesses, id)) return res.status(400).json({ error: 'Choose a valid business.' });
  req.business = businesses[id];
  next();
});
const collection = () => client.db(process.env.MONGODB_DB || 'sales').collection('app_state');
app.get(stateRoutes, async (req, res) => {
  try {
    const doc = await collection().findOne({ _id: req.business.documentId });
    // A new desktop installation must not seed sample stock or import stale browser data.
    const empty = process.env.RMT_STORAGE === 'sqlite' || req.business.id === 'trading' ? { inventory: [], logs: [], workbookArchives: [] } : null;
    res.json({ state: doc?.state || empty, revision: doc?.revision || 0, businessId: req.business.id });
  }
  catch { res.status(503).json({ error: 'The local database is unavailable.' }); }
});
app.put(stateRoutes, async (req, res) => {
  const { state, revision } = req.body || {};
  if (req.body?.businessId !== undefined && req.body.businessId !== req.business.id) return res.status(400).json({ error: 'The records belong to a different business.' });
  if (!state || !Array.isArray(state.inventory) || !Array.isArray(state.logs) || !Array.isArray(state.workbookArchives) || !Number.isInteger(revision) || revision < 0) return res.status(400).json({ error: 'Invalid application data.' });
  try {
    if (revision === 0) {
      await collection().insertOne({ _id: req.business.documentId, revision: 1, state, updatedAt: new Date() });
    } else {
      const result = await collection().updateOne({ _id: req.business.documentId, revision }, { $set: { state, updatedAt: new Date() }, $inc: { revision: 1 } });
      if (!result.matchedCount) return res.status(409).json({ error: 'Data changed in another tab. Export your changes, then reload.' });
    }
    res.json({ revision: revision + 1 });
  } catch (err) { res.status(err.code === 11000 ? 409 : 503).json({ error: err.code === 11000 ? 'Data changed in another tab. Export your changes, then reload.' : 'Database save failed. Your browser backup is still available.' }); }
});
app.get('/', (req, res) => res.sendFile('sales.html', { root: __dirname }));
app.get('/sales.html', (req, res) => res.sendFile('sales.html', { root: __dirname }));
for (const dir of ['js', 'css', 'assets']) app.use('/' + dir, express.static(path.join(__dirname, dir)));
let listener, shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (listener) await new Promise(resolve => listener.close(resolve));
  await client.close();
  if (process.connected) process.disconnect();
}
// The desktop owns this process. Closing/crashing the shell must not orphan SQLite.
if (process.send) {
  process.on('message', message => { if (message === 'shutdown') void shutdown(); });
  process.on('disconnect', () => { void shutdown(); });
}
client.connect().then(async () => {
  if (shuttingDown) return;
  listener = app.listen(port, '127.0.0.1', () => console.log(`RMT ready: http://localhost:${port} (${process.env.RMT_STORAGE === 'sqlite' ? 'SQLite' : 'MongoDB'})`));
  listener.on('error', async err => { console.error('The local server could not start.', err.message); await shutdown(); process.exitCode = 1; });
}).catch(err => { console.error('The database could not start.', err.message); process.exitCode = 1; if (process.connected) process.disconnect(); });
