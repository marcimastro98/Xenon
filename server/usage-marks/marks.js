'use strict';

// A new install's first week, and Bit's one question to it.
//
// Why: about four in five new installs are gone within a week, and nothing said why.
// Two anonymous signals, both through what exists already:
//
//   * First steps (`start.*`): the first time a new install saw the first question (`ask`),
//     answered it (`how`) and the one after (`what`), finished (`mode.*`: 3 in 10 never did,
//     and nothing said where they stopped), edited the dashboard, placed a widget, opened
//     Settings, opened the Store or paired a phone. Each is counted ONCE per install and only
//     in its first 7 days, through the anonymous feature counts
//     (engine/usage-stats.js, so nothing while that setting is off), and the hub reads them
//     against `start.open`: the new installs that opened Xenon. The open goes in before any
//     other step, and only an install BORN on a build that counts all of this (version-ping
//     noteBirth's `firstWeek`) counts at all: one born on an older build and updated in its
//     first days never sent its early steps, so the share would be of a week half seen.
//   * The check-in: after a couple of days Bit asks "Is Xenon working for you?" once, with
//     five answers. Only an answer the person PRESSES is sent (hub POST /feedback/leave,
//     ask 'day3'), with the OS and nothing else.
//
// The support sheet's two counts (`support.sheet`, `support.go`) pass through here too, the free
// week's two (`trial.sheet`: offered, `trial.tap`: its key pressed), and
// the Store's news (`drop.stage`, `drop.card`, `drop.open`: a drop shown full screen, shown as
// a card, opened in the Store, never which one), and the things to try Bit offers after "Not sure
// what to do with it" (`checkin.uses`: offered, `checkin.use`: one was tried, never which):
// they have no first-week gate, they are plain counts.
//
// An install counts as new only when it was SEEN being born (updates/version-ping.js
// `born: 'known'`): an old install whose state file was lost must not look a week old.
// State is one small file in DATA_DIR (usage-marks.json), written atomically; a missing or
// broken file reads as "nothing marked yet", which can at worst count a step twice.

const path = require('path');
const fsp = require('fs').promises;

const STATE_BASENAME = 'usage-marks.json';
const START = Object.freeze([
  // The base the hub divides by, not a step: the page says it at every load, it counts once.
  'open',
  'ask', 'how', 'what',
  'mode.dashboard', 'mode.widgets', 'mode.both', 'edit', 'widget', 'settings', 'store', 'phone',
  // The starter layout picked at the first run (packages/core/src/starter-presets.js IDS).
  'preset.essentials', 'preset.gaming', 'preset.work', 'preset.streaming', 'preset.monitoring',
  'preset.cooling', 'preset.coding', 'preset.study', 'preset.music', 'preset.news', 'preset.football', 'preset.home',
  // What this PC's own hardware can do (js/usage-ask/gear-step.js): shown, and something of it left on.
  'gear', 'gear.on',
  // A widget of one's own, right after the first run (js/first-run/first-make.js): shown, kept, put on the desktop.
  'make', 'make.keep', 'make.desk',
]);
const SUPPORT = Object.freeze(['support.sheet', 'support.go', 'trial.sheet', 'trial.tap']);
const DROP = Object.freeze(['drop.stage', 'drop.card', 'drop.open']);
const USES = Object.freeze(['checkin.uses', 'checkin.use']);
// The day-3 answers: at most five, the most Bit's card shows (hub-message-clean.js).
const CHECKIN_REASONS = Object.freeze(['useful', 'purpose', 'setup', 'heavy', 'broken']);
const FIRST_WEEK_DAYS = 7;
const CHECKIN_FROM_DAY = 2;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const STAGES = new Set(['', 'filed', 'answered']);

const utcDay = (at) => new Date(at).toISOString().slice(0, 10);

// Whole days between two UTC days, or -1 when either is not a day.
function daysBetween(from, to) {
  if (!DAY_RE.test(String(from)) || !DAY_RE.test(String(to))) return -1;
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}

function osWord(platform) {
  if (platform === 'win32') return 'win';
  if (platform === 'darwin') return 'mac';
  if (platform === 'linux') return 'linux';
  return '';
}

/**
 * @param {object} o
 * @param {string} o.dataDir
 * @param {(id: string) => boolean} o.record      usage-stats record(): false when not counted
 * @param {() => Promise<{first: string, born: string, firstWeek?: boolean}>} o.birth
 * @param {(url: string, body: object) => Promise<{ok: boolean}>} o.send
 * @param {string} o.hubBase
 * @param {(file: string, data: string) => Promise<void>} o.write  atomic write
 * @param {() => number} [o.now]
 * @param {string} [o.platform]
 */
function createMarks({ dataDir, record, birth, send, hubBase, write, now = Date.now, platform = process.platform }) {
  let state = null;          // { marked: string[], checkin: '' | 'filed' | 'answered' }
  let queue = Promise.resolve();

  const file = () => path.join(dataDir, STATE_BASENAME);

  async function load() {
    if (state) return state;
    let parsed = null;
    try { parsed = JSON.parse(await fsp.readFile(file(), 'utf8')); } catch { /* none yet */ }
    const marked = Array.isArray(parsed?.marked) ? parsed.marked.filter((m) => START.includes(m)) : [];
    state = { marked: [...new Set(marked)], checkin: STAGES.has(parsed?.checkin) ? parsed.checkin : '' };
    return state;
  }

  // One change at a time, so two steps at once cannot write over each other.
  function change(fn) {
    const run = queue.then(async () => {
      const s = await load();
      const out = await fn(s);
      if (out?.save) await write(file(), JSON.stringify({ v: 1, marked: s.marked, checkin: s.checkin }));
      return out ? out.value : undefined;
    });
    queue = run.catch(() => {});
    return run;
  }

  // Days since this install was seen being born, or -1 when it was not. With `wholeWeek`, -1
  // also for a birth noted by a build that did not count the first week from its start.
  async function age(wholeWeek = false) {
    try {
      const b = await birth();
      if (b?.born !== 'known' || (wholeWeek && b.firstWeek !== true)) return -1;
      return daysBetween(b.first, utcDay(now()));
    } catch { return -1; }
  }

  // Counted and remembered, or neither: with the counts off it is not remembered, so it
  // can still count if the person turns the counts on later in the week.
  function countOnce(s, step) {
    if (record('start.' + step) !== true) return false;
    s.marked.push(step);
    return true;
  }

  /** One step or support count. Returns whether it was counted now. */
  async function mark(id) {
    if (SUPPORT.includes(id) || DROP.includes(id) || USES.includes(id)) return { ok: true, counted: record(id) === true };
    const step = typeof id === 'string' && id.startsWith('start.') ? id.slice(6) : '';
    if (!START.includes(step)) return { ok: false, error: 'bad_request' };
    const days = await age(true);
    if (days < 0 || days >= FIRST_WEEK_DAYS) return { ok: true, counted: false };
    const counted = await change((s) => {
      if (s.marked.includes(step)) return { value: false };
      // The first run places starter widgets itself, before its answer is counted: a widget
      // counts only once the install has chosen how to use Xenon.
      if (step === 'widget' && !s.marked.some((m) => m.startsWith('mode.'))) return { value: false };
      // Every step is a share of the installs that opened Xenon, so the open goes in first.
      const opened = !s.marked.includes('open');
      if (opened && !countOnce(s, 'open')) return { value: false };
      const now = step === 'open' || countOnce(s, step);
      return { value: now, save: now || opened };
    });
    return { ok: true, counted };
  }

  /** Is Bit's question due on this install? */
  async function checkin() {
    const s = await load();
    const days = await age();
    const due = s.checkin === '' && days >= CHECKIN_FROM_DAY && days < FIRST_WEEK_DAYS;
    return { ok: true, due, reasons: due ? CHECKIN_REASONS : [] };
  }

  /** The question is in Bit's inbox: never file it again. */
  function filed() {
    return change((s) => {
      if (s.checkin !== '') return { value: { ok: true } };
      s.checkin = 'filed';
      return { value: { ok: true }, save: true };
    });
  }

  /** The person pressed an answer: send it once, with the OS and nothing else. */
  async function answer(reason) {
    if (!CHECKIN_REASONS.includes(reason)) return { ok: false, error: 'bad_request' };
    const go = await change((s) => {
      if (s.checkin === 'answered') return { value: false };
      s.checkin = 'answered';
      return { value: true, save: true };
    });
    if (!go) return { ok: true, sent: false };
    const res = await send(hubBase + '/feedback/leave', { ask: 'day3', reason, os: osWord(platform) });
    return { ok: true, sent: res?.ok === true };
  }

  return { mark, checkin, filed, answer };
}

module.exports = { createMarks, START, SUPPORT, DROP, USES, CHECKIN_REASONS, FIRST_WEEK_DAYS, CHECKIN_FROM_DAY, daysBetween, osWord };
