'use strict';
// The two lists of js/capabilities/catalog-pc.js as the assistant reads them: short, in GB and dates.

const GAMES_MAX = 40;                     // of each list: enough to choose from, small enough for every model
const PROGRAMS_MAX = 6;
const GB = 1024 ** 3;

const oneDecimal = (n) => Math.round(n * 10) / 10;

/** @param {{ library: () => Promise<any> }} steam server/steam/ */
async function games(steam) {
  const lib = await steam.library();
  if (!lib) return { ok: false, error: 'no_steam' };
  const row = (g) => ({ id: g.id, name: g.name, gb: oneDecimal(g.bytes / GB) });
  const played = lib.games.filter((g) => g.playedAt).sort((a, b) => b.playedAt - a.playedAt);
  const others = lib.games.filter((g) => !g.playedAt).sort((a, b) => b.bytes - a.bytes);
  return {
    ok: true, total: lib.games.length,
    ...(lib.dated ? {} : { undated: true }),
    neverOpened: others.slice(0, GAMES_MAX).map(row),
    played: played.slice(0, GAMES_MAX).map((g) => ({ ...row(g), lastPlayed: new Date(g.playedAt).toLocaleDateString('sv-SE') })),
  };
}

/** @param {() => Promise<any>} processes server/performance/processes-read.js */
async function programs(processes) {
  const p = await processes();
  if (!p?.totalMB) return { ok: false, error: 'unavailable' };
  const top = (key) => p.apps.filter((a) => a[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, PROGRAMS_MAX);
  return {
    ok: true, totalGb: oneDecimal(p.totalMB / 1024), usedGb: oneDecimal(p.usedMB / 1024),
    byMemory: top('m').map((a) => ({ name: a.n, gb: oneDecimal(a.m / 1024), pct: Math.round((a.m / p.totalMB) * 100) })),
    byCpu: top('c').map((a) => ({ name: a.n, cpu: a.c })),
  };
}

/** @param {{ steam?: any, processes?: any }} d */
const run = (d, action) => (action.type === 'gameLibrary'
  ? games(d.steam || require('../steam/index.js').steam)
  : programs(d.processes || require('../performance/processes-read.js').readProcesses));

module.exports = { run };
