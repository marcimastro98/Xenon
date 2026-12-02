'use strict';
// The Antigravity bridge's own file in the data folder: the port and the token the hook script
// sends back (hook.js), and when THIS data folder linked agy's hooks (0: it did not). The token is
// minted here and never leaves the PC; every ingest route checks it.

const crypto = require('node:crypto');
const fsp = require('node:fs').promises;
const path = require('node:path');
const { DATA_DIR } = require('../engine/paths.js');
const { writeFileAtomic } = require('../files/atomic-write.js');

const BRIDGE_FILE = path.join(DATA_DIR, 'antigravity-bridge.json');

const state = { token: '', loaded: false };

async function readBridge(file = BRIDGE_FILE) {
  try {
    const j = JSON.parse(await fsp.readFile(file, 'utf8'));
    return {
      port: Number.isInteger(j.port) ? j.port : 0,
      token: typeof j.token === 'string' && /^[0-9a-f]{48}$/.test(j.token) ? j.token : '',
      linkedAt: Number.isFinite(j.linkedAt) && j.linkedAt > 0 ? j.linkedAt : 0,
    };
  } catch { return { port: 0, token: '', linkedAt: 0 }; }
}

async function writeBridge(next, file = BRIDGE_FILE) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await writeFileAtomic(file, JSON.stringify(next));
  state.token = next.token;
  state.loaded = true;
}

/** The token for this port, minted once; the file is rewritten only when something changed. */
async function ensureToken(port, file = BRIDGE_FILE) {
  const cur = await readBridge(file);
  const token = cur.token || crypto.randomBytes(24).toString('hex');
  if (cur.token !== token || cur.port !== port) await writeBridge({ ...cur, port, token }, file);
  state.token = token;
  state.loaded = true;
  return token;
}

async function setLinkedAt(linkedAt, file = BRIDGE_FILE) {
  const cur = await readBridge(file);
  await writeBridge({ ...cur, linkedAt }, file);
}

async function loadToken(file = BRIDGE_FILE) {
  if (!state.loaded) {
    state.token = (await readBridge(file)).token;
    state.loaded = true;
  }
  return state.token;
}

/** Whether a request carries the bridge token, compared in constant time. */
async function authorized(req) {
  const token = await loadToken();
  const got = String(req.headers?.['x-xenon-bridge'] || '');
  if (!token || got.length !== token.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(token)); } catch { return false; }
}

module.exports = { BRIDGE_FILE, readBridge, ensureToken, setLinkedAt, authorized, _state: state };
