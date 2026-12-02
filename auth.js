'use strict';
const { randomBytes, scryptSync, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const deriveKey = promisify(scrypt);
const credentialsPath = () => process.env.RMT_AUTH_FILE || path.join(__dirname, '.local', 'auth.json');

function saveCredentials(username, password, file = credentialsPath()) {
  if (typeof username !== 'string' || !username.trim() || username.length > 100 ||
      typeof password !== 'string' || password.length < 8 || password.length > 256) {
    throw new Error('Provide a username and a password between 8 and 256 characters.');
  }
  const salt = randomBytes(16).toString('hex');
  const record = { username: username.trim(), salt, hash: scryptSync(password, salt, 64).toString('hex') };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + '.' + randomBytes(8).toString('hex') + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify(record, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  return record;
}

function installAuth(app) {
  let account;
  try {
    account = JSON.parse(fs.readFileSync(credentialsPath(), 'utf8'));
    if (!account.username || !/^[a-f0-9]{32}$/.test(account.salt) || !/^[a-f0-9]{128}$/.test(account.hash)) throw new Error();
  } catch { throw new Error('Login account is missing or invalid. Configure .local/auth.json before starting the app.'); }
  const sessions = new Map();
  const lifetime = 8 * 60 * 60 * 1000;
  let failures = 0, blockedUntil = 0;
  const cookie = token => `rmt_session=${token}; HttpOnly; SameSite=Strict; Path=/`;
  const tokenFor = req => (req.headers.cookie || '').split(';').map(item => item.trim()).find(item => item.startsWith('rmt_session='))?.slice(12);
  const sessionFor = req => {
    const token = tokenFor(req), session = sessions.get(token);
    if (!session || session.expires <= Date.now()) { sessions.delete(token); return null; }
    return session;
  };
  const cleanup = setInterval(() => {
    for (const [token, session] of sessions) if (session.expires <= Date.now()) sessions.delete(token);
  }, 60000);
  cleanup.unref();
  const requireLogin = (req, res, next) => {
    if (!sessionFor(req)) return res.status(401).json({ error: 'Please log in to access the sales system.' });
    if (req.method !== 'GET' && req.headers.origin !== `http://${req.headers.host}`) return res.sendStatus(403);
    next();
  };

  // All authentication changes must come from this app's browser origin.
  app.use('/api/auth', (req, res, next) => {
    if (req.method !== 'GET' && req.headers.origin !== `http://${req.headers.host}`) return res.sendStatus(403);
    next();
  });
  app.get('/api/auth/session', (req, res) => {
    const session = sessionFor(req);
    res.json({ authenticated: !!session, username: session ? account.username : null });
  });
  app.post('/api/auth/login', async (req, res) => {
    if (Date.now() < blockedUntil) {
      res.set('Retry-After', String(Math.ceil((blockedUntil - Date.now()) / 1000)));
      return res.status(429).json({ error: 'Too many attempts. Please wait one minute and try again.' });
    }
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || username.length > 100 || typeof password !== 'string' || password.length > 256) {
      return res.status(400).json({ error: 'Enter your username and password.' });
    }
    try {
      const hash = await deriveKey(password, account.salt, 64);
      if (!timingSafeEqual(hash, Buffer.from(account.hash, 'hex')) || username.trim() !== account.username) {
        if (++failures >= 5) { blockedUntil = Date.now() + 60000; failures = 0; }
        return res.status(401).json({ error: 'Incorrect username or password.' });
      }
      failures = 0;
      sessions.delete(tokenFor(req));
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { expires: Date.now() + lifetime });
      res.set('Set-Cookie', cookie(token));
      res.json({ authenticated: true, username: account.username });
    } catch { res.status(500).json({ error: 'Unable to log in right now. Please try again.' }); }
  });
  app.post('/api/auth/logout', (req, res) => {
    sessions.delete(tokenFor(req));
    res.set('Set-Cookie', cookie('') + '; Max-Age=0');
    res.json({ authenticated: false });
  });
  app.post('/api/auth/account', requireLogin, async (req, res) => {
    if (Date.now() < blockedUntil) return res.status(429).json({ error: 'Too many attempts. Please wait one minute and try again.' });
    const { username, currentPassword, newPassword = '', confirmPassword = '' } = req.body || {};
    if (typeof username !== 'string' || !username.trim() || username.length > 100 ||
        typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 256 ||
        typeof newPassword !== 'string' || typeof confirmPassword !== 'string' ||
        (newPassword && (newPassword.length < 8 || newPassword.length > 256)) || newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Enter a username and your current password. A new password must be 8–256 characters and match its confirmation.' });
    }
    const previous = account;
    try {
      const hash = await deriveKey(currentPassword, previous.salt, 64);
      if (!timingSafeEqual(hash, Buffer.from(previous.hash, 'hex'))) {
        if (++failures >= 5) { blockedUntil = Date.now() + 60000; failures = 0; }
        return res.status(401).json({ error: 'The current password is incorrect.' });
      }
      // A second update or logout may have completed while the hash was calculated.
      if (account !== previous || !sessionFor(req)) return res.status(409).json({ error: 'Your account or session changed. Reload and try again.' });
      account = saveCredentials(username, newPassword || currentPassword);
      failures = 0;
      sessions.clear();
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { expires: Date.now() + lifetime });
      res.set('Set-Cookie', cookie(token));
      res.json({ username: account.username });
    } catch { res.status(500).json({ error: 'Could not save your account. Your previous login details remain active. Please try again.' }); }
  });
  return requireLogin;
}

module.exports = { installAuth, saveCredentials };
