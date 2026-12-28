// Steam on this PC, read from its own files (server/steam/): the installed games, when each was last opened, the
// screenshots of this day in other years. Every game, id and account here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseVdf, under } = require('../steam/vdf.js');
const { readLibrary } = require('../steam/library.js');
const { onThisDay } = require('../steam/screenshots.js');
const { steamPlace } = require('../steam/place.js');
const { createSteam } = require('../steam/index.js');

const MARCH = 1772000000;   // seconds: 25 Feb 2026
const NOW = new Date(2026, 11, 28, 18, 30);

function tempDir(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'xenon-steam-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const put = (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };
const quote = (v) => `"${String(v).replace(/[\\"]/g, '\\$&')}"`;
const vdf = (o) => Object.entries(o).map(([k, v]) => (typeof v === 'object' ? `${quote(k)}\n{\n${vdf(v)}\n}` : `${quote(k)}\t\t${quote(v)}`)).join('\n');

function game(folder, id, name, more = {}) {
  put(path.join(folder, 'steamapps', `appmanifest_${id}.acf`), vdf({ AppState: { appid: id, Universe: 1, name, StateFlags: 4, installdir: name, SizeOnDisk: 5e9, ...more } }));
  mkdirSync(path.join(folder, 'steamapps', 'common', name), { recursive: true });
}
const played = (root, account, apps, appsKey = 'apps') => put(path.join(root, 'userdata', account, 'config', 'localconfig.vdf'),
  vdf({ UserLocalConfigStore: { friends: { 1: { name: 'Somebody' } }, Software: { Valve: { Steam: { [appsKey]: apps } } } } }));

test('the text files: nested blocks, escaped values, keys in one case, and what is broken left out', () => {
  const d = parseVdf('"Root" { "Path" "D:\\\\Games\\\\Steam" "Say" "a \\"b\\"" "Inner" { "K" "1" } } }}} "Tail" "x"');
  assert.equal(under(d, 'root', 'path'), 'D:\\Games\\Steam');
  assert.equal(under(d, 'root', 'say'), 'a "b"');
  assert.equal(under(d, 'root', 'inner', 'k'), '1');
  assert.equal(d.tail, 'x');
  assert.equal(under(d, 'root', 'path', 'deeper'), undefined);
  assert.equal(under(parseVdf('"__proto__" { "polluted" "yes" }'), 'polluted'), undefined);
  assert.equal({}.polluted, undefined);
});

test('the installed games of every drive, with the last time each was opened by anybody here', async (t) => {
  const root = tempDir(t);
  const second = tempDir(t);
  put(path.join(root, 'steamapps', 'libraryfolders.vdf'), vdf({ libraryfolders: { 0: { path: root }, 1: { path: second }, contentstatsid: '77' } }));
  game(root, 101, 'Paper Lantern');
  game(root, 102, 'Copper Tide', { StateFlags: 1026 });
  game(second, 201, 'Night Harbor', { SizeOnDisk: 9e10 });
  game(second, 202, 'Quiet Orbit');
  game(root, 228980, 'Steamworks Common Redistributables');
  game(root, 900, 'Proton 9.0');
  played(root, '11', { 101: { LastPlayed: MARCH }, 201: { LastPlayed: MARCH - 9e6, cloud: { last_sync_state: 'synchronized' } } });
  played(root, '12', { 201: { LastPlayed: MARCH - 5e6 }, 202: { LastPlayed: '0' } }, 'Apps');
  const { games, dated } = await readLibrary(root);
  assert.equal(dated, true);
  assert.deepEqual(games.map((g) => [g.id, g.name, g.bytes, g.playedAt]), [
    ['101', 'Paper Lantern', 5e9, MARCH * 1000], ['201', 'Night Harbor', 9e10, (MARCH - 5e6) * 1000], ['202', 'Quiet Orbit', 5e9, 0],
  ], 'one still downloading, a runtime and a shared package are not games to open');
  assert.ok(games.every((g) => Math.abs(g.installedAt - Date.now()) < 3600e3), 'the folder says when it was installed');
});

test('without a file that says when, no game is called never opened', async (t) => {
  const root = tempDir(t);
  game(root, 101, 'Paper Lantern');
  assert.equal((await readLibrary(root)).dated, false, 'no account signed in here');
  played(root, '11', { 101: { cloud: { a: '1' } } });
  assert.equal((await readLibrary(root)).dated, false, 'an account, but not one date: Steam keeps it elsewhere now');
  put(path.join(root, 'userdata', '11', 'config', 'localconfig.vdf'), '"UserLocalConfigStore" { "Software"');
  assert.equal((await readLibrary(root)).games.length, 1, 'a file Steam is writing costs the dates, not the games');
});

test('the list of drives as it was before 2021, and a date from another planet', async (t) => {
  const root = tempDir(t);
  const second = tempDir(t);
  put(path.join(root, 'steamapps', 'libraryfolders.vdf'), vdf({ LibraryFolders: { TimeNextStatsReport: '1', 1: second, 2: '..\\relative' } }));
  game(second, 201, 'Night Harbor');
  game(second, 202, 'Quiet Orbit');
  played(root, '11', { 201: { LastPlayed: 86400 }, 202: { LastPlayed: MARCH } });
  assert.deepEqual((await readLibrary(root)).games.map((g) => g.playedAt), [0, MARCH * 1000]);
});

test('the screenshots of this day in other years, by the date in their names', async (t) => {
  const root = tempDir(t);
  const shot = (app, name) => put(path.join(root, 'userdata', '11', '760', 'remote', app, 'screenshots', name), 'x');
  shot('101', '20251228190211_1.jpg');
  shot('101', '20251228190215_1.png');
  shot('201', '20231228080000_2.jpg');
  shot('101', '20261228090000_1.jpg');
  shot('101', '20251227235959_1.jpg');
  put(path.join(root, 'userdata', '11', '760', 'remote', '101', 'screenshots', 'thumbnails', '20251228190211_1.jpg'), 'x');
  const seen = (await onThisDay(root, NOW)).map((s) => [s.year, s.game, path.basename(s.path)]).sort();
  assert.deepEqual(seen, [[2023, '201', '20231228080000_2.jpg'], [2025, '101', '20251228190211_1.jpg'], [2025, '101', '20251228190215_1.png']]);
});

test('where Steam is: the registry on Windows, the usual places elsewhere, nowhere without it', async (t) => {
  const home = tempDir(t);
  const there = path.join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam');
  mkdirSync(path.join(there, 'steamapps'), { recursive: true });
  assert.equal(await steamPlace({ platform: 'linux', homedir: home }), there);
  assert.equal(await steamPlace({ platform: 'darwin', homedir: home }), '');
  const reg = (text, err = null) => (_cmd, args, _o, done) => { assert.deepEqual(args.slice(0, 2), ['query', 'HKCU\\Software\\Valve\\Steam']); done(err, text); };
  const env = { 'ProgramFiles(x86)': path.join(home, 'nothing') };
  assert.equal(await steamPlace({ platform: 'win32', env, execFile: reg(`\r\n    SteamPath    REG_SZ    ${there}\r\n`) }), there);
  assert.equal(await steamPlace({ platform: 'win32', env, execFile: reg('', new Error('no key')) }), '');
});

test('the library is read once every half hour, and a PC without Steam answers null', async (t) => {
  const root = tempDir(t);
  game(root, 101, 'Paper Lantern');
  put(path.join(root, 'userdata', '11', '760', 'remote', '101', 'screenshots', '20221228100000_1.jpg'), 'x');
  let at = 0;
  let asked = 0;
  const steam = createSteam({ place: async () => { asked += 1; return root; }, clock: () => at });
  await Promise.all([steam.library(), steam.library()]);
  assert.equal(asked, 1);
  at = 31 * 60000;
  assert.equal((await steam.library()).games.length, 1);
  assert.equal(asked, 2);
  assert.deepEqual((await steam.memories(NOW)).map((s) => [s.year, s.game]), [[2022, 'Paper Lantern']]);
  const none = createSteam({ place: async () => '' });
  assert.equal(await none.library(), null);
  assert.deepEqual(await none.memories(NOW), []);
});

test('one odd manifest costs its own game, and a read that failed is tried again', async (t) => {
  const root = tempDir(t);
  game(root, 101, 'Paper Lantern');
  put(path.join(root, 'steamapps', 'appmanifest_102.acf'), '"AppState" { "name" { } "StateFlags" "4" }');
  put(path.join(root, 'steamapps', 'appmanifest_103.acf'), '"AppState" { "name" "Copper Tide" "StateFlags" { } }');
  assert.deepEqual((await readLibrary(root)).games.map((g) => g.id), ['101']);
  let tries = 0;
  const steam = createSteam({ place: async () => { tries += 1; if (tries === 1) throw new Error('busy'); return root; } });
  await assert.rejects(steam.library(), /busy/);
  assert.equal((await steam.library()).games.length, 1);
});
