'use strict';
// What the person's own folders remember: their oldest photo, video, song or document, and the pictures saved on this
// day in other years. Only names and dates are looked at, no file is opened. A page hears a year; where a file is stays
// in this module's memory and is never written.

const fsp = require('node:fs').promises;
const path = require('node:path');

// Downloads keep what was unpacked, with the dates of who made it: no place for "your oldest file".
const KINDS = Object.freeze(['desktop', 'documents', 'pictures', 'videos', 'downloads']);
const NOT_FOR_OLDEST = 'downloads';
const PICTURE = /\.(?:jpe?g|png|webp)$/i;                 // what a page can show (search/filesearch.js THUMB_EXTS)
const OWN = /\.(?:jpe?g|png|webp|heic|tiff?|mp4|mov|avi|wmv|mpe?g|3gp|mp3|wav|m4a|docx?|odt|xlsx?|ods|pptx?|odp)$/i;
const NOT_OWN = /^(?:[.$~]|node_modules$|my games$|windowspowershell$|powershell$|visual studio)|\.(?:app|photoslibrary|bundle)$/i;
const FROM_BYTES = 40 * 1024;                             // smaller ones are icons and templates
const DEPTH_MAX = 6;
const FILES_MAX = 15000;
const TIME_MAX_MS = 12000;
const AT_ONCE = 16;
const OLD_YEARS = 5;                                      // from how old the oldest is worth a word
const COPIED = 200;                                       // more pictures than this on one day were copied, not taken
// Dates programs write when they have none: the start of their clock.
const NO_DATE = Object.freeze(['1980-01-01', '1980-02-01', '1985-10-26', '2000-01-01']);
const YEAR_FROM = 1995;

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function dateOf(ms) {
  const d = new Date(ms);
  const odd = Number.isNaN(d.getTime()) || d.getFullYear() < YEAR_FROM || NO_DATE.includes(`${d.getFullYear()}-${dayOf(d)}`);
  return odd ? null : d;
}

async function entriesOf(dir) {
  try { return await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
}

/**
 * Every file of the person's own kinds, folder by folder, nearest first.
 * @param {{ kind: string, dir: string }[]} roots
 * @param {(file: string, stat: import('node:fs').Stats, kind: string) => void} see
 * @returns {Promise<boolean>} false when it stopped at its limits
 */
async function walk(roots, see, clock) {
  const until = clock() + TIME_MAX_MS;
  const queue = roots.map((r) => ({ ...r, depth: 0 }));
  let seen = 0;
  while (queue.length) {
    if (seen > FILES_MAX || clock() > until) return false;
    const { kind, dir, depth } = queue.shift();
    const entries = (await entriesOf(dir)).filter((e) => !NOT_OWN.test(e.name));
    if (depth < DEPTH_MAX) queue.push(...entries.filter((e) => e.isDirectory()).map((e) => ({ kind, dir: path.join(dir, e.name), depth: depth + 1 })));
    const files = entries.filter((e) => e.isFile() && OWN.test(e.name)).map((e) => path.join(dir, e.name));
    seen += files.length;
    for (let i = 0; i < files.length; i += AT_ONCE) {
      await Promise.all(files.slice(i, i + AT_ONCE).map(async (file) => {
        try { see(file, await fsp.stat(file), kind); } catch { /* gone meanwhile */ }
      }));
    }
  }
  return true;
}

/**
 * @param {{ folder: (kind: string) => Promise<string>, allowed: () => boolean, clock?: () => number }} deps
 *   folder: where one of KINDS is; allowed: whether looking there brings up no question of the system
 */
function createKeepsakes({ folder, allowed, clock = Date.now }) {
  const nothing = Object.freeze({ oldest: null, pictures: [] });
  let kept = { day: '', found: Promise.resolve(nothing) };

  async function look(now) {
    const roots = await Promise.all(KINDS.map(async (kind) => ({ kind, dir: await folder(kind) })));
    const today = dayOf(now);
    const pictures = [];
    let oldest = null;
    const whole = await walk(roots, (file, st, kind) => {
      const at = dateOf(st.mtimeMs);
      if (!at || at >= now || st.size < FROM_BYTES) return;
      if (kind !== NOT_FOR_OLDEST && (!oldest || st.mtimeMs < oldest.at)) oldest = { path: file, at: Math.round(st.mtimeMs) };
      if (PICTURE.test(file) && dayOf(at) === today && at.getFullYear() < now.getFullYear()) pictures.push({ year: at.getFullYear(), path: file });
    }, clock);
    const old = whole && oldest && now.getFullYear() - new Date(oldest.at).getFullYear() >= OLD_YEARS;   // half a look is no ground for "the oldest"
    const perYear = new Map();
    for (const p of pictures) perYear.set(p.year, (perYear.get(p.year) || 0) + 1);
    return { oldest: old ? oldest : null, pictures: pictures.filter((p) => perYear.get(p.year) <= COPIED) };
  }

  /**
   * Looked at once a day, whoever asks first.
   * @param {Date} now
   * @returns {Promise<{ oldest: { path: string, at: number } | null, pictures: { year: number, path: string }[] }>}
   */
  return function keepsakes(now) {
    if (!allowed()) return Promise.resolve(nothing);
    const day = `${now.getFullYear()}-${dayOf(now)}`;
    if (kept.day !== day) kept = { day, found: look(now) };
    return kept.found;
  };
}

module.exports = { createKeepsakes, KINDS };
