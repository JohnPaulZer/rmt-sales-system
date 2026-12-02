'use strict';

module.exports = function installSettings(app, client, requireLogin) {
  const collection = () => client.db(process.env.MONGODB_DB || 'sales').collection('app_settings');
  app.use('/api/settings', requireLogin);
  app.get('/api/settings', async (req, res) => {
    try {
      const doc = await collection().findOne({ _id: 'main' });
      res.json({ settings: doc?.settings || { lowStockThreshold: 10 }, revision: doc?.revision || 0 });
    } catch { res.status(503).json({ error: 'Cannot load shop settings. Check the database connection.' }); }
  });
  app.put('/api/settings', async (req, res) => {
    const { settings, revision } = req.body || {};
    const threshold = settings?.lowStockThreshold;
    if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0 || threshold > 1000000 ||
        !Number.isInteger(revision) || revision < 0) {
      return res.status(400).json({ error: 'Enter a low-stock threshold between 0 and 1,000,000 kg.' });
    }
    const saved = { lowStockThreshold: threshold };
    try {
      if (revision === 0) {
        await collection().insertOne({ _id: 'main', settings: saved, revision: 1 });
      } else {
        const result = await collection().updateOne({ _id: 'main', revision }, { $set: { settings: saved }, $inc: { revision: 1 } });
        if (!result.matchedCount) return res.status(409).json({ error: 'Settings changed in another tab. Reload settings before saving again.' });
      }
      res.json({ settings: saved, revision: revision + 1 });
    } catch (err) {
      res.status(err.code === 11000 ? 409 : 503).json({ error: err.code === 11000 ? 'Settings changed in another tab. Reload settings before saving again.' : 'Could not save settings. Please try again.' });
    }
  });
};
