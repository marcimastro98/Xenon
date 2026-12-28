'use strict';
// The screenshots Steam took on this day in other years. Their names carry the moment (20251228190211_1.jpg) and their
// folder the game, so no picture is opened to know.

const fsp = require('node:fs').promises;
const path = require('node:path');

const SHOT = /^(\d{4})(\d{4})\d{6}_\d+\.(?:jpe?g|png)$/i;
const pad = (n) => String(n).padStart(2, '0');
const list = async (dir) => { try { return await fsp.readdir(dir); } catch { return []; } };

/**
 * @param {string} root Steam's folder
 * @param {Date} now
 * @returns {Promise<{ year: number, game: string, path: string }[]>} game: Steam's id for it
 */
async function onThisDay(root, now) {
  const day = pad(now.getMonth() + 1) + pad(now.getDate());
  const out = [];
  for (const account of await list(path.join(root, 'userdata'))) {
    const remote = path.join(root, 'userdata', account, '760', 'remote');
    for (const game of await list(remote)) {
      const dir = path.join(remote, game, 'screenshots');
      for (const name of await list(dir)) {
        const m = SHOT.exec(name);
        if (m && m[2] === day && Number(m[1]) < now.getFullYear()) out.push({ year: Number(m[1]), game, path: path.join(dir, name) });
      }
    }
  }
  return out;
}

module.exports = { onThisDay };
