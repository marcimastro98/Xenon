'use strict';
// Bit's days and what it told on them, on disk: DATA_DIR/bit-days.json (log.js, choose.js). Held in memory once
// read, written when something is told and every few minutes of counting. Left out of the backup on purpose: it is
// about this PC. Switching the day's fact off deletes it.

const path = require('path');
const fsp = require('fs').promises;
const { writeFileAtomic } = require('../files/atomic-write.js');
const { readOwn } = require('../files/own-file.js');
const { normalizeDays, daysBetween } = require('./log.js');
const { REMEMBER_DAYS } = require('./choose.js');
const { KINDS } = require('./facts.js');

const FILE = 'bit-days.json';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TEXT_MAX = 120;
const CAN = Object.freeze(['disk', 'play', 'look', 'reveal', 'quiet']);
// did: its button's work stands (it can be taken back); go: pressed at least once, for the count.
const FLAGS = Object.freeze(['shown', 'open', 'why', 'go', 'did']);

const text = (v) => (typeof v === 'string' ? v.slice(0, TEXT_MAX) : '');

function normalizeVars(raw) {
  const plain = Object.entries(raw && typeof raw === 'object' ? raw : {})
    .filter(([, v]) => typeof v === 'boolean' || typeof v === 'string' || Number.isFinite(v));
  return Object.fromEntries(plain.map(([k, v]) => [k.slice(0, 20), typeof v === 'string' ? text(v) : v]));
}

/** One telling as kept: { d, kind, vars, can, ref, undo } and its flags; null when it is none. */
function normalizeTold(raw) {
  if (!raw || !DAY_RE.test(raw.d) || !KINDS.includes(raw.kind)) return null;
  const flags = Object.fromEntries(FLAGS.map((k) => [k, raw[k] === true]));
  return { d: raw.d, kind: raw.kind, vars: normalizeVars(raw.vars), can: CAN.includes(raw.can) ? raw.can : '', ref: text(raw.ref), undo: text(raw.undo), ...flags };
}

function normalize(raw) {
  const told = (Array.isArray(raw?.told) ? raw.told : []).map(normalizeTold).filter(Boolean).sort((a, b) => (a.d < b.d ? -1 : 1));
  return { v: 1, days: normalizeDays(raw?.days), told };
}

/** @param {{ dataDir: string, warn?: (msg: string) => void }} opts */
function createDaysStore({ dataDir, warn = (_msg) => {} }) {
  const file = path.join(dataDir, FILE);
  let state = null;
  let loading = null;
  let dirty = false;
  let writing = Promise.resolve();   // one write at a time: a deletion waits for it, or the file would come back

  async function read() {
    const text = await readOwn(file);
    if (text === null) return normalize(null);
    try { return normalize(JSON.parse(text)); }
    catch (e) {
      warn(`bit-daily: ${FILE} could not be read, the days start again: ${e.message}`);
      return normalize(null);
    }
  }

  // Rejects while another program holds the file: its days are not lost for that, it is read the next time somebody asks.
  async function ready() {
    if (state) return state;
    loading ??= read().catch((e) => { loading = null; throw e; });
    const first = await loading;
    state ??= first;
    return state;
  }

  function inTurn(work) {
    const now = writing.then(work);
    writing = now.catch(() => {});
    return now;
  }

  const flush = () => inTurn(async () => {
    if (!dirty || !state) return;
    dirty = false;
    try { await writeFileAtomic(file, JSON.stringify(state) + '\n'); }
    catch (e) { dirty = true; throw e; }
  });

  return {
    ready,
    flush,
    peek: () => state,
    setDays(days) { state = { ...state, days }; dirty = true; },
    /** The day's fact told, in front of the ones still worth remembering. */
    tell(raw) {
      const next = normalizeTold(raw);
      const told = state.told.filter((x) => x.d !== next.d && daysBetween(x.d, next.d) <= REMEMBER_DAYS);
      state = { ...state, told: [...told, next] };
      dirty = true;
      return flush();
    },
    /** A change to the telling of `day`. */
    async mark(day, change) {
      if (!state.told.some((x) => x.d === day)) return;   // switched off meanwhile
      state = { ...state, told: state.told.map((x) => (x.d === day ? { ...x, ...change } : x)) };
      dirty = true;
      await flush();
    },
    clear() {
      state = normalize(null);
      dirty = false;
      return inTurn(() => fsp.rm(file, { force: true }));
    },
  };
}

module.exports = { createDaysStore, FILE };
