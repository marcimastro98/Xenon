'use strict';
// Xenon's entry in Antigravity's global hooks file, ~/.gemini/config/hooks.json
// (https://antigravity.google/docs/hooks/): the only code here that writes ANOTHER program's file.
// The file is an object of named hooks; ours is the one named HOOK_NAME and nothing else is
// touched. A file that cannot be read as that object is refused, never replaced; the original
// is kept once, byte for byte, beside it (.xenon-backup); nothing is written when nothing changed;
// unlink takes out only ours, and a file we created that is left empty goes with it.
// repair() rewrites ours only when THIS data folder made the link (linkedAt) and the command it
// runs moved (a new node or install path), so a second Xenon never takes the hooks over.

const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const { DATA_DIR } = require('../engine/paths.js');
const { writeFileAtomic } = require('../files/atomic-write.js');
const { quotePosix, wrapperPath, wrapperBody } = require('../codex/link-command.js');
const bridgeFile = require('./bridge-file.js');
const { WAIT_MS } = require('./bridge.js');

const HOOK_NAME = 'xenon-dashboard';
const HOOK_SCRIPT = path.join(__dirname, 'hook.js');
const WRAPPER_NAME = 'antigravity-hook.cmd';
const BACKUP_SUFFIX = '.xenon-backup';
// Seconds agy gives the hook. PreToolUse outlasts the hub's own wait, so the hub always answers
// first; the others only forward and end at once.
const PERMISSION_TIMEOUT_S = Math.ceil(WAIT_MS / 1000) + 15;
const EVENT_TIMEOUT_S = 10;

/** @typedef {{ home?: string, dataDir?: string }} Where  a temporary home and data folder in tests */

function hooksPath(home = os.homedir()) { return path.join(home, '.gemini', 'config', 'hooks.json'); }

async function readHooksFile(file) {
  let raw;
  try { raw = await fsp.readFile(file, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return { exists: false, raw: '', json: {} };
    return { exists: true, raw: '', json: null };
  }
  if (!raw.trim()) return { exists: true, raw, json: {} };
  try {
    const j = JSON.parse(raw.replace(/^﻿/, ''));
    return { exists: true, raw, json: j && typeof j === 'object' && !Array.isArray(j) ? j : null };
  } catch { return { exists: true, raw, json: null }; }
}

/** The command line agy runs: node and the script by absolute path, then the bridge file. */
function hookCommand({ platform = process.platform, node = process.execPath, dataDir = DATA_DIR } = {}) {
  const bridge = path.join(dataDir, 'antigravity-bridge.json');
  if (platform !== 'win32') return [node, HOOK_SCRIPT, bridge].map(quotePosix).join(' ');
  // A shell wraps the line in one pair of quotes on Windows, which mangles quotes inside it
  // (the Codex lesson, codex/link-command.js): the bare path of a .cmd in the data folder holds
  // the quoted node and script. A data folder that is not a bare word keeps the quoted line.
  const wrapper = wrapperPath(dataDir, platform, WRAPPER_NAME);
  return wrapper ? wrapper + ' ' + bridge : `"${node}" "${HOOK_SCRIPT}" "${bridge}"`;
}

/** Our named hook: who started, every tool call (the approval), and the end of a turn. */
function ourEntry(command) {
  const handler = (timeout) => ({ type: 'command', command, timeout });
  return {
    SessionStart: [handler(EVENT_TIMEOUT_S)],
    PreToolUse: [{ matcher: '*', hooks: [handler(PERMISSION_TIMEOUT_S)] }],
    Stop: [handler(EVENT_TIMEOUT_S)],
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function ensureWrapper(dataDir) {
  const wrapper = wrapperPath(dataDir, process.platform, WRAPPER_NAME);
  if (!wrapper) return;
  const body = wrapperBody(process.execPath, HOOK_SCRIPT);
  const cur = await fsp.readFile(wrapper, 'utf8').catch(() => null);
  if (cur !== body) await writeFileAtomic(wrapper, body);
}

/** @param {Where} [where] */
async function status({ home, dataDir = DATA_DIR } = {}) {
  const f = await readHooksFile(hooksPath(home));
  const ours = f.json?.[HOOK_NAME];
  const { linkedAt } = await bridgeFile.readBridge(path.join(dataDir, 'antigravity-bridge.json'));
  return {
    linked: !!(ours && typeof ours === 'object'),
    current: !!ours && same(ours, ourEntry(hookCommand({ dataDir }))),
    ours: linkedAt > 0,
    unreadable: f.json === null,
  };
}

/** @param {number} port @param {Where} [where] */
async function link(port, { home, dataDir = DATA_DIR } = {}) {
  const file = hooksPath(home);
  const f = await readHooksFile(file);
  if (f.json === null) return { ok: false, error: 'unreadable', ...(await status({ home, dataDir })) };
  const bridge = path.join(dataDir, 'antigravity-bridge.json');
  await bridgeFile.ensureToken(port, bridge);
  await ensureWrapper(dataDir);
  const entry = ourEntry(hookCommand({ dataDir }));
  if (!f.exists || !same(f.json[HOOK_NAME], entry)) {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    if (f.exists && f.raw && !fs.existsSync(file + BACKUP_SUFFIX)) await writeFileAtomic(file + BACKUP_SUFFIX, f.raw);
    await writeFileAtomic(file, JSON.stringify({ ...f.json, [HOOK_NAME]: entry }, null, 2) + '\n');
  }
  const cur = await bridgeFile.readBridge(bridge);
  if (!cur.linkedAt) await bridgeFile.setLinkedAt(Date.now(), bridge);
  return { ok: true, ...(await status({ home, dataDir })) };
}

/** @param {Where} [where] */
async function unlink({ home, dataDir = DATA_DIR } = {}) {
  const file = hooksPath(home);
  const f = await readHooksFile(file);
  if (f.json && Object.hasOwn(f.json, HOOK_NAME)) {
    const next = { ...f.json };
    delete next[HOOK_NAME];
    const createdByUs = !fs.existsSync(file + BACKUP_SUFFIX);
    if (Object.keys(next).length === 0 && createdByUs) await fsp.unlink(file).catch(() => {});
    else await writeFileAtomic(file, JSON.stringify(next, null, 2) + '\n');
  }
  await bridgeFile.setLinkedAt(0, path.join(dataDir, 'antigravity-bridge.json'));
  return { ok: true, ...(await status({ home, dataDir })) };
}

/** A link this data folder made whose command moved is brought up to date; nothing else. */
/** @param {number} port @param {Where} [opts] */
async function repair(port, opts = {}) {
  const st = await status(opts);
  if (st.linked && st.ours && !st.current) return link(port, opts);
  return st;
}

module.exports = { HOOK_NAME, hooksPath, hookCommand, ourEntry, status, link, unlink, repair, BACKUP_SUFFIX };
