'use strict';
// What a rating ticket, the free week and the welcome Sparks are tied to: a hash of the machine's own id.
// Unlike the install id it survives reinstalling Xenon, or a new vote and a new week
// would be one reinstall away. The raw value never leaves this file, and each use has a
// scope label of its own, so the hashes cannot be matched with each other.
//
// Windows reads the registry here; macOS and Linux go through the collector seam.
// A machine with no readable id falls back to what the caller gives: a vote takes the
// install id and only loses the reinstall protection, the others have no fallback and get ''.

const crypto = require('crypto');
const { execFile } = require('child_process');

const SCOPE_RATING = 'xenon-rating-pc-v1';
const SCOPE_TRIAL = 'xenon-trial-pc-v1';   // the hub keeps it keyed (src/trial-pc.js there): never change it
const SCOPE_WELCOME_PC = 'xenon-welcome-pc-v1';   // the same, in the hub's src/welcome-sparks.js
const READ_TIMEOUT_MS = 4000;
const GUID_RE = /MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{16,64})/;

function parseMachineGuid(text) {
  const m = GUID_RE.exec(String(text || ''));
  return m ? m[1].toLowerCase() : '';
}

function windowsMachineId() {
  return new Promise((resolve) => {
    execFile('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
      { timeout: READ_TIMEOUT_MS, windowsHide: true },
      (err, stdout) => resolve(err ? '' : parseMachineGuid(stdout)));
  });
}

const hashed = (scope, raw) => crypto.createHash('sha256').update(`${scope}|${raw}`).digest('hex');

// `collectors` is the seam (null on Windows); `fallback` gives the install id.
/** @param {{ collectors: any, fallback?: () => Promise<string>, scope?: string }} opts */
function createPcId({ collectors, fallback, scope = SCOPE_RATING }) {
  let value = '';
  return async function pcId() {
    if (value) return value;
    let raw = '';
    try { raw = collectors ? await collectors.machineId() : await windowsMachineId(); } catch { raw = ''; }
    if (!raw && !fallback) return '';
    value = hashed(scope, raw || `install|${await fallback()}`);
    return value;
  };
}

module.exports = { createPcId, parseMachineGuid, SCOPE_TRIAL, SCOPE_WELCOME_PC };
