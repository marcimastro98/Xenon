'use strict';
// What leaves the notifications feed before newer ones push it out: the ones the person removed, and
// those older than the time chosen in Settings (windowsNotifications.keepHours, 0 = never).
//
// Only Xenon's feed: the PC's own notification center keeps its copy, and the reader seeds the feed from
// it at every start, so what was removed by hand is remembered in DATA_DIR/notifications-removed.json,
// or it would come back. The file holds no notification, only a digest of each one and the time up to
// which everything was cleared.

const path = require('path');
const { createHash } = require('crypto');
const { DATA_DIR } = require('../engine/paths.js');
const { writeFileAtomic } = require('../files/atomic-write.js');
const { readOwn } = require('../files/own-file.js');
const { hub } = require('../settings/current.js');
const { notifWatch } = require('./winnotif-state.js');

const FILE = path.join(DATA_DIR, 'notifications-removed.json');
const KEYS_MAX = 200;
const KEY_RE = /^[0-9a-f]{16}$/;
const HOUR_MS = 3600000;
const CHECK_MAX_MS = 5 * 60000;   // a timer stands still while the PC sleeps, so never one long wait

let removed = { clearedAt: 0, keys: [] };
let loading = null;

// The reader's own id and time: ours (`id`) starts again with every run.
function keyOf(item) {
  return createHash('sha256').update(`${item.aumid || item.app}\n${item.srcId}\n${item.at}`).digest('hex').slice(0, 16);
}

function normalize(raw) {
  const clearedAt = Number.isFinite(raw?.clearedAt) && raw.clearedAt > 0 ? raw.clearedAt : 0;
  const keys = Array.isArray(raw?.keys) ? raw.keys.filter((k) => typeof k === 'string' && KEY_RE.test(k)) : [];
  return { clearedAt, keys: keys.slice(-KEYS_MAX) };
}

function wasRemoved(item) {
  return item.at <= removed.clearedAt || removed.keys.includes(keyOf(item));
}

async function read(file) {
  try {
    const text = await readOwn(file);
    if (text !== null) removed = normalize(JSON.parse(text));
  } catch (e) {
    // At worst what was removed shows once more, until it is removed again.
    console.warn(`notifications: the removed ones could not be read: ${e.message}`);
  }
}

/** Reads the file, once. */
function load(file = FILE) {
  loading ??= read(file);
  return loading;
}

/**
 * Takes these out of the feed and remembers them. `all`: everything up to the newest of them, the older
 * ones the feed has no room for included.
 * @param {number[]} ids @param {{ all?: boolean, file?: string }} [opts]
 * @returns {Promise<boolean>} whether the feed changed
 */
async function remove(ids, { all = false, file = FILE } = {}) {
  await load(file);
  const gone = notifWatch.items.filter((it) => ids.includes(it.id));
  if (!gone.length) return false;
  notifWatch.items = notifWatch.items.filter((it) => !gone.includes(it));
  removed = all
    ? { ...removed, clearedAt: Math.max(removed.clearedAt, ...gone.map((it) => it.at)) }
    : normalize({ ...removed, keys: [...removed.keys, ...gone.map(keyOf)] });
  await writeFileAtomic(file, `${JSON.stringify(removed)}\n`);
  return true;
}

function keepMs() {
  return (hub.settings?.windowsNotifications?.keepHours || 0) * HOUR_MS;
}

function expired(item, now = Date.now()) {
  const keep = keepMs();
  return keep > 0 && now - item.at >= keep;
}

/** Calls `check` when the oldest one in the feed is due to go; it arms the next one. */
function armExpiry(check) {
  clearTimeout(notifWatch.expiryTimer);
  notifWatch.expiryTimer = null;
  const keep = keepMs();
  if (!keep || !notifWatch.items.length) return;
  const due = Math.min(...notifWatch.items.map((it) => it.at)) + keep - Date.now();
  notifWatch.expiryTimer = setTimeout(check, Math.min(CHECK_MAX_MS, Math.max(1000, due)));
  notifWatch.expiryTimer.unref();
}

function _resetForTest() {
  removed = { clearedAt: 0, keys: [] };
  loading = null;
}

module.exports = { load, remove, wasRemoved, expired, armExpiry, normalize, _resetForTest };
