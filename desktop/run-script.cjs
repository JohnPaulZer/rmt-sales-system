'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Background services can inherit a launcher's pipes after the launcher exits.
// Log to files and wait for the actual process exit, never for pipe EOF.
module.exports = function runScript(root, data, script, { args = [], timeout = 90000, signal } = {}) {
  return new Promise((resolve, reject) => {
    const log = fs.openSync(path.join(data, 'launcher.log'), 'a');
    let child;
    try {
      child = spawn(path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, script), ...args],
        { cwd: root, windowsHide: true, stdio: ['ignore', log, log], signal,
          env: { ...process.env, RMT_DESKTOP_DATA_DIR: data } });
    } finally { fs.closeSync(log); }
    let timedOut = false;
    const timer = timeout ? setTimeout(() => { timedOut = true; child.kill(); }, timeout) : null;
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => {
      clearTimeout(timer);
      if (timedOut) reject(new Error(`Startup took too long. See ${path.join(data, 'launcher.log')}`));
      else if (code !== 0) reject(new Error(`The launcher could not finish (exit ${code}). See ${path.join(data, 'launcher.log')}`));
      else resolve();
    });
  });
};
