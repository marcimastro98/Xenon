'use strict';
// The games Steam has installed on this PC, from its own files: name, size and the last time each was opened. Nothing
// is asked of Steam or the internet, and nothing but games is read: no account, no friends, no purchases.
//   steamapps/libraryfolders.vdf            the drives with games
//   steamapps/appmanifest_<id>.acf          one per installed game
//   userdata/<account>/config/localconfig.vdf   when each was last opened

const fsp = require('node:fs').promises;
const path = require('node:path');
const { parseVdf, under } = require('./vdf.js');

const MANIFEST = /^appmanifest_(\d{1,10})\.acf$/;
const INSTALLED = 4;                       // the bit of StateFlags for "fully installed"
const STEAM_BORN_S = Date.UTC(2003, 8, 12) / 1000;
const TEXT_MAX_BYTES = 32 * 1024 * 1024;
// What Steam installs beside games, and the programs it sells.
const NOT_A_GAME = /redistributable|linux runtime|^proton\b|steamvr|dedicated server|soundtrack|\bsdk\b|benchmark|3dmark|wallpaper engine|^blender$|obs studio|lossless scaling|borderless gaming|retroarch|soundpad|authoring tools|\b(?:mod|level|map) (?:kit|tools|editor)\b/i;

/** @typedef {{ id: string, name: string, bytes: number, playedAt: number, installedAt: number }} Game
 *   playedAt, installedAt: in ms, 0 when Steam or the drive does not say */

async function readVdf(file) {
  try {
    if ((await fsp.stat(file)).size > TEXT_MAX_BYTES) return null;
    return parseVdf(await fsp.readFile(file, 'utf8'));
  } catch { return null; }                 // not there, or Steam is writing it: that part is not known
}

const list = async (dir) => { try { return await fsp.readdir(dir); } catch { return []; } };
const bornAt = async (dir) => { try { return Math.round((await fsp.stat(dir)).birthtimeMs) || 0; } catch { return 0; } };

/** The folders that hold games: Steam's own, then the ones on other drives. */
async function folders(root) {
  const file = await readVdf(path.join(root, 'steamapps', 'libraryfolders.vdf')) || await readVdf(path.join(root, 'config', 'libraryfolders.vdf'));
  // A block with its path, or the path alone as Steam wrote it before 2021.
  const others = Object.values(under(file, 'libraryfolders') || {}).map((v) => (typeof v === 'object' ? v.path : v));
  const all = [root, ...others.filter((p) => typeof p === 'string' && path.isAbsolute(p))].map((p) => path.normalize(p));
  const same = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  return all.filter((p, i) => all.findIndex((q) => same(q) === same(p)) === i);
}

// A value where a block stands instead is no value.
const word = (v) => (typeof v === 'string' ? v : '');

function seconds(v) {
  const s = Number(word(v));
  return s >= STEAM_BORN_S && s <= Date.now() / 1000 + 86400 ? s : 0;
}

/** When each game was last opened, by any account of this PC; null when no account's file could be read. */
async function lastPlayed(root) {
  const seen = new Map();
  let read = false;
  for (const account of await list(path.join(root, 'userdata'))) {
    const apps = under(await readVdf(path.join(root, 'userdata', account, 'config', 'localconfig.vdf')), 'userlocalconfigstore', 'software', 'valve', 'steam', 'apps');
    if (!apps) continue;
    read = true;
    for (const [id, app] of Object.entries(apps)) seen.set(id, Math.max(seen.get(id) || 0, seconds(app?.lastplayed)));
  }
  return read ? seen : null;
}

async function readGame(folder, file) {
  const app = under(await readVdf(path.join(folder, 'steamapps', file)), 'appstate');
  const name = word(app?.name).replace(/[™®©]/g, '').trim();
  if (!name || !(Number(word(app.stateflags)) & INSTALLED) || NOT_A_GAME.test(name)) return null;
  const dir = path.basename(word(app.installdir));
  return {
    id: MANIFEST.exec(file)[1], name, bytes: Math.max(0, Number(word(app.sizeondisk)) || 0), playedAt: seconds(app.lastplayed) * 1000,
    installedAt: dir ? await bornAt(path.join(folder, 'steamapps', 'common', dir)) : 0,
  };
}

/**
 * @param {string} root Steam's folder (place.js)
 * @returns {Promise<{ games: Game[], dated: boolean }>} dated: Steam says when games were opened, so one without a
 *   date was never opened
 */
async function readLibrary(root) {
  const games = [];
  for (const folder of await folders(root)) {
    for (const file of await list(path.join(folder, 'steamapps'))) {
      const game = MANIFEST.test(file) ? await readGame(folder, file) : null;
      if (game && !games.some((g) => g.id === game.id)) games.push(game);
    }
  }
  const played = await lastPlayed(root);
  for (const g of games) g.playedAt = Math.max(g.playedAt, (played?.get(g.id) || 0) * 1000);
  return { games, dated: games.some((g) => g.playedAt > 0) && !!played };
}

module.exports = { readLibrary };
