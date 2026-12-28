'use strict';
// What the engine reads for the day's fact (facts.js), once a day and only for the kinds that may be told: the first
// drive's summary, the programs' memory, the last two sessions of a game, the games on this PC, this day in other
// years, the fans. The readers are handed in (index.js); one that fails costs its own fact.

const DiskIntelligence = require('../js/disk/disk-intelligence.js');
const { picks } = require('../steam/picks.js');

const SESSION_MIN_S = 10 * 60;            // shorter ones say nothing about a game's FPS
const SESSION_FRESH_MS = 36 * 60 * 60 * 1000;
const FPS_FROM = 20;
const FAN_MODES = Object.freeze(['auto', 'balanced']);
// The system's own, which nobody can do anything about.
const SYSTEM = new Set(['system', 'registry', 'memory compression', 'secure system', 'svchost', 'dwm', 'lsass', 'csrss',
  'kernel_task', 'windowserver', 'launchd', 'systemd', 'gnome-shell', 'kwin_wayland', 'plasmashell', 'xorg']);

const bare = (name) => String(name || '').trim().toLowerCase().replace(/\.exe$/, '');

// "C:", or the volume's name where drives have no letter ("Macintosh HD").
const driveName = ({ drive, label, path }) => /^[a-z]:/i.exec(String(drive || ''))?.[0] || String(label || path || '/');

/** The number the disk screen shows first (js/disk-widget/): what can go without risk on the first drive. */
async function readDisk(disk) {
  if (!disk) return null;
  const s = await disk.status();
  const first = s?.index?.on && s.index.ready && !s.index.building ? s.roots?.[0] : null;
  const o = first ? await disk.overview(first.i) : null;
  if (!o?.ok) return null;
  const forecast = o.insights?.forecast;
  return {
    safe: DiskIntelligence.analyze(o).safeBytes,
    daysToFull: forecast?.state === 'filling' ? forecast.daysToFull : null,
    drive: driveName(first),
  };
}

/** The program that holds the most memory, the system's own and a game being played left out. */
async function readMemory(processes, game) {
  const p = await processes();
  if (!p?.totalMB) return null;
  const playing = bare(game());
  const top = p.apps.filter((a) => !SYSTEM.has(bare(a.n)) && bare(a.n) !== playing).reduce((best, a) => (!best || a.m > best.m ? a : best), null);
  return top && { app: top.n, mb: top.m, pct: Math.round((top.m / p.totalMB) * 100) };
}

/** The last game against the time before: null when either was too short to say. */
function readFps(sessions, now) {
  const c = sessions?.compare('');
  const { latest, previous } = c || {};
  if (!latest || !previous || now - latest.end > SESSION_FRESH_MS) return null;
  if (latest.durationS < SESSION_MIN_S || previous.durationS < SESSION_MIN_S || previous.avgFps < FPS_FROM) return null;
  return { game: latest.game, fps: latest.avgFps, pct: ((latest.avgFps - previous.avgFps) / previous.avgFps) * 100 };
}

/**
 * This day in another year: the screenshots of a game (`shots`), or else the pictures saved then; the richest year of
 * them, one whose game has a name first.
 * @returns {Promise<{ years: number, game: string, shots: boolean, paths: string[] } | null>}
 */
async function readBack(steam, keepsakes, now) {
  const taken = await steam.memories(now);
  const all = taken.length ? taken : (await keepsakes(now)).pictures.map((p) => ({ ...p, game: '' }));
  const groups = new Map();
  for (const p of all) groups.set(`${p.year} ${p.game}`, [...(groups.get(`${p.year} ${p.game}`) || []), p]);
  const best = [...groups.values()].sort((a, b) => Number(!!b[0].game) - Number(!!a[0].game) || b.length - a.length)[0];
  return best ? { years: now.getFullYear() - best[0].year, game: best[0].game, shots: taken.length > 0, paths: best.map((p) => p.path).sort() } : null;
}

/** Whether the fans Xenon drives have a quieter mode to try. */
async function readFans(fans) {
  const m = await fans();
  return m?.drive === 'on' && FAN_MODES.includes(m.mode);
}

/**
 * @param {{
 *   disk: () => any, sessions: () => any, processes: () => Promise<any>, game: () => string, fans: () => Promise<any>,
 *   steam: { library: () => Promise<any>, memories: (now: Date) => Promise<any[]> },
 *   keepsakes: (now: Date) => Promise<{ oldest: { path: string, at: number } | null, pictures: { year: number, path: string }[] }>,
 *   account: () => Promise<number>, warn?: (msg: string) => void,
 * }} from account: when this person's account was made on this PC, in ms, 0 when the drive does not say
 */
function createReadings({ disk, sessions, processes, game, fans, steam, keepsakes, account, warn = (_msg) => {} }) {
  const readers = {
    disk: { kinds: ['space', 'full'], read: () => readDisk(disk()) },
    memory: { kinds: ['memory'], read: () => readMemory(processes, game) },
    fps: { kinds: ['fps'], read: (now) => readFps(sessions(), now.getTime()) },
    games: { kinds: ['unplayed', 'forgotten'], read: async (now) => picks(await steam.library(), now) },
    back: { kinds: ['back'], read: (now) => readBack(steam, keepsakes, now) },
    oldest: { kinds: ['oldest'], read: async (now) => (await keepsakes(now)).oldest?.at || 0 },
    met: { kinds: ['met'], read: account },
    fans: { kinds: ['quiet'], read: () => readFans(fans) },
  };

  /** What the facts of `kinds` need, read one after the other: this is never in a hurry. */
  return async function read(kinds, now) {
    const out = {};
    for (const [name, r] of Object.entries(readers)) {
      if (!r.kinds.some((kind) => kinds.includes(kind))) continue;
      try { out[name] = await r.read(now); } catch (e) { warn(`bit-daily: ${name} could not be read: ${e.message}`); }
    }
    return out;
  };
}

module.exports = { createReadings, readBack };
