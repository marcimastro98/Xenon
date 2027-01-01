'use strict';
// The program that listens to what the PC plays and says how strong each slice of the sound is
// (`xenon-capture listen`, apps/capture/src/listen.rs). Started with the first source asked for and
// stopped with the last. Only numbers come back, never sound, and never from the microphone.

const fs = require('fs');
const { spawn: defaultSpawn } = require('child_process');

const BANDS = 32;
const MAX_LINE = 64 * 1024;
const STATES = new Set(['playing', 'no_app', 'no_permission', 'unsupported', 'failed']);
// One that dies this young cannot do it here: an engine from before `listen`, or a blocked file.
const YOUNG_MS = 2500;
const RETRY_MS = 1500;
const GIVE_UP_MS = 60000;
const MAX_YOUNG = 3;

/** @typedef {{ app: string, state: string, bands: number[], bass: number, mid: number, treble: number, level: number, beats: number }} SpectrumReading */

const part = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1000, v)) / 1000 : 0);

/** A source with nothing to show, and why. @returns {SpectrumReading} */
const empty = (app, state, beats = 0) => ({ app, state, bands: new Array(BANDS).fill(0), bass: 0, mid: 0, treble: 0, level: 0, beats });

/** One line of the program as what a widget gets, or null. @returns {SpectrumReading | null} */
function readingOf(line) {
  let m = null;
  try { m = JSON.parse(line); } catch { return null; }
  if (!m || typeof m !== 'object' || typeof m.source !== 'string') return null;
  const beats = Number.isInteger(m.beats) && m.beats >= 0 ? m.beats : 0;
  if (STATES.has(m.state)) return empty(m.source, m.state, beats);
  if (!Array.isArray(m.bands) || m.bands.length !== BANDS) return null;
  return {
    app: m.source, state: 'playing', bands: m.bands.map(part),
    bass: part(m.bass), mid: part(m.mid), treble: part(m.treble), level: part(m.level), beats,
  };
}

/**
 * @param {{ exe: string, onReading: (r: SpectrumReading) => void, spawn?: typeof defaultSpawn,
 *   existsSync?: (file: string) => boolean, now?: () => number }} deps
 */
function createSpectrumListener({ exe, onReading, spawn = defaultSpawn, existsSync = fs.existsSync, now = Date.now }) {
  let proc = null;
  let sources = [];
  let young = 0;
  let retry = null;
  // source → its last reading. The program says a state, or silence, only once: a page that comes
  // later is given this.
  const last = new Map();

  const heard = (reading) => { last.set(reading.app, reading); onReading(reading); };
  const say = (state) => { for (const app of sources) heard(empty(app, state, last.get(app)?.beats)); };

  function ended(child, startedAt) {
    if (proc !== child) return;
    proc = null;
    young = now() - startedAt < YOUNG_MS ? young + 1 : 0;
    if (!sources.length) return;
    const tired = young >= MAX_YOUNG;
    if (tired) { young = 0; say('unsupported'); }
    clearTimeout(retry);
    retry = setTimeout(start, tired ? GIVE_UP_MS : RETRY_MS);
    retry.unref?.();
  }

  function start() {
    clearTimeout(retry);
    retry = null;
    if (proc || !sources.length) return;
    if (!existsSync(exe)) { say('unsupported'); return; }
    const startedAt = now();
    let child = null;
    // argv array, never a shell string.
    try { child = spawn(exe, ['listen'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); } catch { say('failed'); return; }
    proc = child;
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      if (buf.length > MAX_LINE) { buf = ''; return; }
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const reading = readingOf(line);
        // A line already on its way when its source was let go is nobody's.
        if (reading && proc === child && sources.includes(reading.app)) heard(reading);
      }
    });
    child.stdin.on('error', () => { /* it went away: 'exit' says so */ });
    child.on('error', () => ended(child, startedAt));
    child.on('exit', () => ended(child, startedAt));
    ask();
  }

  function ask() {
    try { proc.stdin.write(JSON.stringify({ sources }) + '\n'); } catch { /* 'exit' follows */ }
  }

  function stop() {
    sources = [];
    last.clear();
    clearTimeout(retry);
    retry = null;
    young = 0;
    const child = proc;
    proc = null;
    if (!child) return;
    // A closed stdin is how it is told to end; the kill is for one that is stuck.
    try { child.stdin.end(); } catch { /* already gone */ }
    try { child.kill(); } catch { /* already gone */ }
  }

  /** What to listen to from now on: app names, '' for the whole PC. None stops the program. */
  function listenTo(next) {
    if (next.length === sources.length && next.every((s) => sources.includes(s))) return;
    if (!next.length) { stop(); return; }
    sources = [...next];
    for (const app of last.keys()) if (!sources.includes(app)) last.delete(app);
    if (proc) ask();
    else if (!retry) start();
  }

  return { listenTo, stop, lastOf: (/** @type {string} */ app) => last.get(app), running: () => !!proc, sources: () => [...sources] };
}

module.exports = { createSpectrumListener, readingOf, BANDS };
