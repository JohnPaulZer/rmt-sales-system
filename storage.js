'use strict';
// Both backends keep the same revision-based document API.
const path = require('node:path');
const fs = require('node:fs');

function createStorage() {
  if (process.env.RMT_STORAGE !== 'sqlite') {
    const { MongoClient } = require('mongodb');
    return new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017', { serverSelectionTimeoutMS: 5000 });
  }
  const { DatabaseSync } = require('node:sqlite');
  const file = path.join(process.env.RMT_DATA_DIR || path.join(__dirname, '.local'), 'shop.sqlite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; CREATE TABLE IF NOT EXISTS documents (collection TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (collection, id))');
  return {
    async connect() {},
    async close() { db.close(); },
    db() { return {
      async command() { db.prepare('SELECT 1').get(); return { ok: 1 }; },
      collection(name) { return {
        async findOne({ _id }) {
          const row = db.prepare('SELECT body FROM documents WHERE collection = ? AND id = ?').get(name, _id);
          return row ? JSON.parse(row.body) : null;
        },
        async insertOne(doc) {
          const result = db.prepare('INSERT OR IGNORE INTO documents VALUES (?, ?, ?, ?)').run(name, doc._id, doc.revision, JSON.stringify(doc));
          if (!result.changes) { const error = new Error('Document already exists'); error.code = 11000; throw error; }
        },
        async updateOne({ _id, revision }, update) {
          // The revision check is part of the write, including across processes.
          const doc = await this.findOne({ _id });
          if (!doc || doc.revision !== revision) return { matchedCount: 0 };
          const next = { ...doc, ...update.$set, revision: revision + update.$inc.revision };
          const result = db.prepare('UPDATE documents SET revision = ?, body = ? WHERE collection = ? AND id = ? AND revision = ?').run(next.revision, JSON.stringify(next), name, _id, revision);
          return { matchedCount: Number(result.changes) };
        }
      }; }
    }; }
  };
}
module.exports = { createStorage };
