'use strict';
const fs = require('node:fs');
const { saveCredentials } = require('../auth');
if (!process.env.RMT_AUTH_FILE || fs.existsSync(process.env.RMT_AUTH_FILE)) throw new Error('Account already exists or destination is missing.');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
saveCredentials(input.username, input.password);
