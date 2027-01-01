// tools/first-run-journey: the copy is pointed at the stand-in hub or does not start, the page may
// only make the first run's own writes, and a journey that went wrong says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HUB_FILE, pointAtHub, mayPass, problems } from '../../tools/first-run-journey/rules.mjs';
import { answer } from '../../tools/first-run-journey/hub.mjs';
import { gearProblems } from '../../tools/first-run-journey/gear.mjs';
import { readArgs } from '../../tools/first-run-journey/run.mjs';
import { laterProblems } from '../../tools/first-run-journey/later.mjs';
import { phoneProblems } from '../../tools/first-run-journey/phone.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASE = 'http://127.0.0.1:3057';

test('the hub address in the engine is one line, and the copy gets this PC instead', () => {
  const text = readFileSync(path.join(REPO, HUB_FILE), 'utf8');
  const out = pointAtHub(text, 4443);
  assert.match(out, /^const HUB_BASE = 'https:\/\/127\.0\.0\.1:4443';$/m);
  assert.doesNotMatch(out, /workers\.dev/);
  assert.throws(() => pointAtHub('const OTHER = 1;\n', 4443), /0 lines found/);
  assert.throws(() => pointAtHub(out + out, 4443), /2 lines found/);
});

test('the page may read anything and write only what a first run writes', () => {
  const post = (pathname, body = '{}', origin = BASE) => mayPass({ method: 'POST', url: origin + pathname, body }, BASE);
  assert.equal(mayPass({ method: 'GET', url: BASE + '/settings' }, BASE), true);
  for (const ok of ['/settings', '/api/bit/hatch', '/api/bit/prefs', '/api/bit/name', '/api/usage/mark']) assert.equal(post(ok), true, ok);
  for (const no of ['/startup/auto-open', '/api/update/apply', '/api/bit/reset', '/deck/run']) assert.equal(post(no), false, no);
  assert.equal(post('/actions/run', '{"type":"layerPlace","widget":"tasks"}'), true);
  assert.equal(post('/actions/run', '{"type":"widgetOption","widget":"my-neon"}'), true);
  assert.equal(post('/actions/run', '{"type":"launch","note":"\\"type\\":\\"layerPlace\\""}'), false, 'the type is read, not searched for');
  assert.equal(post('/actions/run', 'not json'), false);
  assert.equal(post('/settings', '{}', 'http://127.0.0.1:3030'), false, 'never another server');
  assert.equal(mayPass({ method: 'DELETE', url: BASE + '/settings' }, BASE), false);
});

test('the pump and the lights may be asked only where they are invented', () => {
  const ask = (pathname, type, gear) => mayPass({ method: 'POST', url: BASE + pathname, body: JSON.stringify({ type }) }, BASE, gear);
  for (const [at, type] of [['/actions/run', 'pumpDirect'], ['/api/lighting/effects', ''], ['/bit/messages/read', '']]) assert.deepEqual([ask(at, type, false), ask(at, type, true)], [false, true], at);
  assert.equal(ask('/screen-menu', '', true), false, 'never a window over this screen');
});

test('the hardware step is wrong when Settings opens by itself, or a key opens another page', () => {
  const seen = { on: ['pump', 'lights', 'fans'], byItself: false, keys: ['Fans'], opened: { open: true, page: 'airflow' }, inChat: true, inPocket: true, again: 1 };
  const asked = { gear: 'live', mode: 'dashboard' };
  assert.deepEqual(gearProblems(seen, asked), []);
  assert.match(gearProblems({ ...seen, byItself: true }, asked).join(), /opened by itself/);
  assert.match(gearProblems({ ...seen, opened: { open: true, page: 'screens' } }, asked).join(), /opened "screens", not airflow/);
  assert.match(gearProblems({ ...seen, keys: [] }, asked).join(), /0 keys, 1 parts/);
  assert.match(gearProblems({ ...seen, inChat: false }, asked).join(), /not in the chat with a key/);
  assert.match(gearProblems({ ...seen, inPocket: false }, asked).join(), /not in Bit's pocket/);
  assert.match(gearProblems({ ...seen, again: 0 }, asked).join(), /opened again from the chat, Bit's card has 0 keys/);
  assert.match(gearProblems(seen, { ...asked, mode: 'widgets' }).join(), /over the screen/);
  assert.deepEqual(gearProblems(seen, { ...asked, mode: 'widgets' }, ['POST /screen-menu']), []);
});

const bitAfter = () => ({ hatched: true, setup: true, met: true, name: 'Nova', place: 'topbar', desk: 'all' });
const good = () => ({
  stages: [{ name: '1-where', open: '' }, { name: '4-birth', want: 'birth', open: 'birth' }, { name: '5-dashboard', open: '' }],
  handoff: { gapMs: 16, over: [] },
  after: { usageMode: 'both', firstRun: false, bit: bitAfter() },
  reload: { usageMode: 'both', firstRun: false, bit: bitAfter() },
  posts: ['mode.dashboard', 'preset.gaming', 'ask', 'how', 'what'].map((id) => `/api/usage/mark {"id":"start.${id}"}`),
  hubCalls: ['GET /bit/items', 'POST /bit/hatch'],
  errors: [],
});
const ASKED = { preset: 'gaming', mode: 'dashboard' };

test('a first run that went as it should has no problems', () => {
  assert.deepEqual(problems(good(), ASKED), []);
  const off = good();
  for (const s of [off.after, off.reload]) Object.assign(s.bit, { desk: 'off' });
  assert.deepEqual(problems(off, { ...ASKED, desk: 'no' }), [], 'only in the dashboard');
  const widgets = good();
  for (const s of [widgets.after, widgets.reload]) Object.assign(s, { usageMode: 'widgets' }, { bit: { ...s.bit, desk: 'off' } });
  widgets.posts[0] = '/api/usage/mark {"id":"start.mode.widgets"}';
  assert.deepEqual(problems(widgets, { ...ASKED, mode: 'widgets' }), [], 'widgets only: its name is all it asks');
  const phone = good();
  for (const s of [phone.after, phone.reload]) s.usageMode = 'both';
  phone.posts[0] = '/api/usage/mark {"id":"start.mode.both"}';
  phone.handoff = null;
  assert.deepEqual(problems(phone, { ...ASKED, mode: 'phone', phone: 'keep' }), [], 'on a phone: Bit is born there, and the PC has no hand-over to time');
  const down = good();
  for (const s of [down.after, down.reload]) s.bit = { hatched: false, setup: false, met: true, name: '' };
  down.hubCalls = [];
  assert.deepEqual(problems(down, { ...ASKED, hubDown: true }), [], 'no hub: it cannot boot, and that is all');
});

test('each thing that can go wrong is named', () => {
  const said = (change, asked = ASKED) => { const seen = good(); change(seen); return problems(seen, asked).join('\n'); };
  assert.match(said((s) => { s.stages[2].open = 'room'; }), /Bit's room is open at "5-dashboard"/);
  assert.match(said((s) => { s.stages[1].open = ''; }), /Bit's birth is not on screen at "4-birth"/);
  assert.match(said((s) => { s.handoff.gapMs = 2000; }), /the dashboard showed for 2000 ms/);
  assert.match(said((s) => { s.handoff = { gapMs: null, over: [] }; }), /never gave way to Bit's birth/);
  assert.match(said((s) => { s.handoff.over.push('bm-card: Write to me'); }), /over Bit's birth: bm-card: Write to me/);
  assert.match(said((s) => { s.reload.firstRun = true; }), /reload: the first run is on screen again/);
  assert.match(said((s) => { s.after.usageMode = ''; }), /after: usageMode is "", not both/);
  assert.match(said((s) => { s.after.bit.met = false; }), /after: that its birth opened is not remembered/);
  assert.match(said((s) => { s.after.bit.hatched = false; }), /after: the egg did not hatch on its tap/);
  assert.match(said((s) => { s.after.bit.setup = false; }), /after: the talk is not marked done/);
  assert.match(said((s) => { s.reload.bit.name = ''; }), /reload: its name is "", not Nova/);
  assert.match(said((s) => { s.after.bit.place = 'off'; }), /its place is "off", not topbar/);
  assert.match(said((s) => { s.after.bit.desk = 'off'; }), /desk is "off" after "yes"/);
  assert.match(said((s) => { s.after.bit = null; }), /after: Bit was not read/);
  assert.match(said((s) => { s.reload = null; }), /reload: nothing was read/);
  assert.match(said((s) => { s.posts.splice(1, 1); }), /not counted: start\.preset\.gaming/);
  assert.match(said((s) => { s.posts.pop(); }), /not counted: start\.what/);
  assert.match(said((s) => { s.hubCalls.push('POST /bit/hatch'); }), /hatch 2 times, for 1 tap/);
  assert.match(said((s) => { s.after.bit.hatched = true; }, { ...ASKED, hubDown: true }), /the egg hatched with no hub/);
  assert.match(said((s) => { s.errors.push('x is not defined'); }), /page error: x is not defined/);
});

test('the stand-in hub hatches, counts and refuses the rest', () => {
  const [status, body] = answer('POST', '/bit/hatch');
  assert.equal(status, 200);
  assert.match(body.seed, /^[0-9a-f]{16}$/);
  assert.deepEqual(answer('POST', '/usage'), [200, { ok: true }]);
  assert.deepEqual(answer('POST', '/redeem'), [503, { ok: false }]);
  assert.deepEqual(answer('GET', '/bit/hatch'), [503, { ok: false }]);
});

test('the arguments are read, and a wrong one starts nothing', () => {
  assert.deepEqual(readArgs(['copy', '3057']), { folder: 'copy', port: '3057', preset: 'gaming', mode: 'dashboard', hubDown: false, later: '', desk: 'yes', screens: 'edge', phone: 'keep', make: 'neon', gear: '', browser: false, out: path.join('copy', 'shots') });
  assert.deepEqual(readArgs(['--preset', 'work', 'copy', '3057', '--hub-down', '--mode', 'widgets', '--out', 'o']),
    { folder: 'copy', port: '3057', preset: 'work', mode: 'widgets', hubDown: true, later: '', desk: 'yes', screens: 'edge', phone: 'keep', make: 'neon', gear: '', browser: false, out: 'o' });
  assert.equal(readArgs(['copy', '3057', '--desk', 'no']).desk, 'no');
  assert.equal(readArgs(['copy', '3057', '--screens', 'one']).screens, 'one');
  assert.throws(() => readArgs(['copy', '3057', '--screens', 'three']), /--screens is one of edge, one/);
  assert.equal(readArgs(['copy', '3057', '--mode', 'phone', '--phone', 'hide']).phone, 'hide');
  assert.throws(() => readArgs(['copy', '3057', '--phone', 'maybe']), /--phone is one of keep, hide, later/);
  assert.equal(readArgs(['copy', '3057', '--make', 'drink']).make, 'drink');
  assert.equal(readArgs(['copy', '3057', '--gear', 'steps', '--browser']).gear, 'steps');
  assert.throws(() => readArgs(['copy', '3057', '--gear', 'car']), /--gear is one of live, steps/);
  assert.throws(() => readArgs(['copy', '3057', '--browser', '--mode', 'both']), /a dashboard only/);
  assert.throws(() => readArgs(['copy', '3057', '--make', 'cake']), /--make is one of neon, drink/);
  assert.throws(() => readArgs(['copy', '3057', '--desk', 'maybe']), /--desk is yes or no/);
  assert.equal(readArgs(['copy', '3057', '--later', 'work']).later, 'work');
  assert.throws(() => readArgs(['copy', '3057', '--later', 'work', '--mode', 'widgets']), /needs a dashboard/);
  assert.throws(() => readArgs(['copy', '3057', '--later', 'a/b']), /not a preset id/);
  assert.throws(() => readArgs(['copy']), /usage:/);
  assert.throws(() => readArgs(['copy', '3057', '--mode', 'tv']), /is not one of/);
  assert.throws(() => readArgs(['copy', '3057', '--preset', '../x']), /not a preset id/);
});

// ── --mode phone: the door and the device, once the first run is over (phone.mjs) ──

test('a phone that came in leaves its door open and one device; nobody leaves everything shut', () => {
  const open = { enabled: true, devices: 1, pairing: false };
  const shut = { enabled: false, devices: 0, pairing: false };
  assert.deepEqual(phoneProblems(open, 'keep'), []);
  assert.deepEqual(phoneProblems(open, 'hide'), []);
  assert.deepEqual(phoneProblems(shut, 'later'), []);
  assert.match(phoneProblems(shut, 'keep').join('\n'), /the door is shut on the phone that came in[\s\S]*0 paired devices, 1 expected/);
  assert.match(phoneProblems({ ...shut, enabled: true }, 'later').join('\n'), /nobody came in, and the door stayed open/);
  assert.match(phoneProblems({ ...open, pairing: true }, 'keep').join('\n'), /a pairing code is still good/);
  assert.deepEqual(phoneProblems(null, 'keep'), ['the paired-device door was not read']);
});

// ── --later: a starter layout from Settings, past the first run (later.mjs) ──

const HOME = { pages: ['Dashboard'], first: ['media', 'perf', 'system'], last: ['media', 'perf', 'system'], settingsOpen: false, card: '' };
const laterGood = () => ({
  before: { ...HOME },
  shown: { pages: ['Dashboard', 'Work'], first: HOME.first, last: ['calendar', 'notes', 'tasks', 'timer'], settingsOpen: false, card: 'This is the Work page.' },
  saved: ['Dashboard', 'Work'],
  back: { ...HOME },
  backSaved: ['Dashboard'],
});

test('a starter page that came, was saved and went back has no problems', () => {
  assert.deepEqual(laterProblems(laterGood(), 'work'), []);
  assert.deepEqual(laterProblems(null, 'work'), ['later: nothing was read']);
});

test('each thing that can go wrong with the starter page is named', () => {
  const said = (change) => { const seen = laterGood(); change(seen); return laterProblems(seen, 'work').join('\n'); };
  assert.match(said((s) => { s.shown.pages = ['Dashboard']; }), /the pages are/);
  assert.match(said((s) => { s.shown.pages = ['Dashboard', 'Gaming']; }), /not the old ones and "Work"/);
  assert.match(said((s) => { s.shown.last = []; }), /has no tiles/);
  assert.match(said((s) => { s.shown.first = ['system']; }), /the first page changed/);
  assert.match(said((s) => { s.shown.settingsOpen = true; }), /Settings stayed/);
  assert.match(said((s) => { s.shown.card = ''; }), /the card says/);
  assert.match(said((s) => { s.saved = ['Dashboard']; }), /was not saved/);
  assert.match(said((s) => { s.back.pages = ['Dashboard', 'Work']; }), /did not put the dashboard back/);
  assert.match(said((s) => { s.backSaved = ['Dashboard', 'Work']; }), /still saved/);
});

// ── update.mjs: an older version's install, then this checkout on the same data ──

test('the update journey refuses only what acts on the PC, and reads what an update must keep', async () => {
  const { mayWrite, stateOf } = await import('../../tools/first-run-journey/update-rules.mjs');
  const post = (pathname, body = '{}', origin = BASE) => mayWrite({ method: 'POST', url: origin + pathname, body }, BASE);
  for (const ok of ['/settings', '/bit/messages/file', '/notes/list', '/api/usage/mark']) assert.equal(post(ok), true, ok);
  for (const no of ['/startup/auto-open', '/api/update/apply', '/deck/run', '/screen-menu']) assert.equal(post(no), false, no);
  assert.equal(post('/actions/run', '{"type":"layerPlace"}'), true);
  assert.equal(post('/actions/run', '{"type":"launch"}'), false);
  assert.equal(post('/settings', '{}', 'http://127.0.0.1:3030'), false, 'never another server');
  const settings = { usageMode: 'dashboard', language: '', firstRunDay: '2026-11-07',
    dashboardLayout: { pages: [{ name: '' }], widgets: { system: { visible: true, page: 'dashboard', x: 16, y: 0, w: 8, h: 8 }, fps: { visible: false } } } };
  assert.deepEqual(stateOf(settings, { hatched: false, prefs: { setup: true } }), {
    usageMode: 'dashboard', language: '', firstRunDay: '2026-11-07', pages: [''],
    tiles: ['system@dashboard:16,0,8x8'], bit: { hatched: false, setup: true },
  });
  assert.equal(stateOf(undefined, null).bit, null, 'an older version without a Bit');
});

test('an update that moved something, or asked a new install\'s questions, is named', async () => {
  const { updateProblems } = await import('../../tools/first-run-journey/update-rules.mjs');
  const state = () => ({ usageMode: 'dashboard', language: '', pages: [''], tiles: ['system@dashboard:16,0,8x8'] });
  const good = () => ({ before: state(), after: state(), reload: state(), shown: { "Bit's room": 1, 'Store news card': 1 }, starterRow: true, errors: [] });
  assert.deepEqual(updateProblems(good()), []);
  assert.deepEqual(updateProblems({ ...good(), starterRow: null }), [], '"widgets only" has no row to look for');
  const said = (change) => { const seen = good(); change(seen); return updateProblems(seen).join('\n'); };
  assert.match(said((s) => { s.shown['the first question'] = 1; }), /the first question showed to someone who updated/);
  assert.match(said((s) => { s.shown['the starter layouts'] = 1; }), /starter layouts showed/);
  assert.match(said((s) => { s.after.usageMode = 'widgets'; }), /usageMode moved/);
  assert.match(said((s) => { s.after.tiles = []; }), /tiles moved/);
  assert.match(said((s) => { s.reload.tiles = []; }), /moved on a reload/);
  assert.match(said((s) => { s.shown['Store news full screen'] = 2; }), /more than once/);
  assert.match(said((s) => { s.starterRow = false; }), /no Starter layouts row/);
  assert.match(said((s) => { s.shown["Bit's room"] = 2; }), /room opened by itself more than once/);
  assert.match(said((s) => { s.errors.push('boom'); }), /page error: boom/);
  assert.deepEqual(updateProblems({ ...good(), after: null, failed: 'stuck' }), ['the journey stopped: stuck', 'nothing was read']);
});

test('the update journey\'s arguments, and the install moved back in its own settings', async () => {
  const { readUpdateArgs, installedEarlier } = await import('../../tools/first-run-journey/update.mjs');
  assert.deepEqual(readUpdateArgs(['copy', '3058']), { folder: 'copy', port: '3058', from: 'v5.2.0', mode: 'dashboard', out: path.join('copy', 'shots') });
  assert.equal(readUpdateArgs(['copy', '3058', '--from', 'v5.1.1', '--mode', 'widgets']).from, 'v5.1.1');
  assert.throws(() => readUpdateArgs(['copy', '3058', '--mode', 'phone']), /is not one of/);
  assert.throws(() => readUpdateArgs(['copy', '3058', '--from', 'v5;rm']), /not a version/);
  assert.throws(() => readUpdateArgs(['copy']), /usage:/);
  const { mkdtempSync, writeFileSync: write, readFileSync: readBack } = await import('node:fs');
  const os = await import('node:os');
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'update-journey-')), 'settings.json');
  write(file, JSON.stringify({ usageMode: 'dashboard', firstRunDay: '2026-11-27' }));
  assert.equal(installedEarlier(file, 20, Date.UTC(2026, 10, 27, 12)), '2026-11-07');
  assert.deepEqual(JSON.parse(readBack(file, 'utf8')), { usageMode: 'dashboard', firstRunDay: '2026-11-07' }, 'nothing else changes');
});

test('a fresh install to try by hand: a folder, a time limit it keeps to, and an address no browser has seen', async () => {
  const { freshPort, readTryArgs } = await import('../../tools/first-run-journey/try.mjs');
  assert.deepEqual(readTryArgs(['copy']), { folder: 'copy', minutes: 90 });
  assert.equal(readTryArgs(['copy', '120']).minutes, 120);
  assert.throws(() => readTryArgs([]), /usage/);
  for (const bad of ['0', '121', '1.5', 'soon']) assert.throws(() => readTryArgs(['copy', bad]), /between 1 and 120/);
  assert.match(await freshPort(), /^\d{4,5}$/);
});

test('the first page is read tile by tile: missing, small, blank, raw words, spilling, empty Deck keys', async () => {
  const { tileProblems } = await import('../../tools/first-run-journey/tiles.mjs');
  const good = { id: 'media', w: 600, h: 400, onScreen: true, text: 'Nothing playing', pictures: 1, spill: false, deck: null };
  assert.deepEqual(tileProblems([good], ['media']), []);
  assert.deepEqual(tileProblems([good], ['media', 'discord'], ['discord']), [], 'a tab of another tile is not a tile of its own');
  assert.deepEqual(tileProblems([good], ['media', 'perf']), ['tile "perf" is in the layout but not on the screen']);
  const bad = [
    { ...good, id: 'a', onScreen: false },
    { ...good, id: 'b', w: 90 },
    { ...good, id: 'c', text: '', pictures: 0 },
    { ...good, id: 'd', text: 'CPU NaN %' },
    { ...good, id: 'e', spill: true },
    { ...good, id: 'deck', deck: { keys: 8, blank: 2, tinted: 6 } },
  ];
  assert.deepEqual(tileProblems(bad, []), [
    'tile "a" runs past the screen', 'tile "b" is 90x400, too small to read', 'tile "c" is blank',
    'tile "d" prints "NaN": CPU NaN %', 'tile "e" has something wider than the tile', 'the Deck in "deck" has 2 empty keys of 8',
  ]);
  assert.deepEqual(tileProblems([{ ...good, text: 'Annulled plans' }], []), [], 'a word that only contains "null" is a word');
  // 30 Nov 2026, macOS WebKit: a Deck below the fold reads every key blank; running past is the problem.
  assert.deepEqual(tileProblems([{ ...good, id: 'deck', onScreen: false, deck: { keys: 24, blank: 24, tinted: 0 } }], []),
    ['tile "deck" runs past the screen']);
});

// 28 Nov 2026: a tile mostly empty (one line over a big box) reads as broken on a first page.
test('a tile empty for most of its height is named, a small gap or a short tile is not', async () => {
  const { tileProblems } = await import('../../tools/first-run-journey/tiles.mjs');
  const tile = { id: 'disk', w: 628, h: 980, onScreen: true, text: 'Storage', pictures: 1, spill: false, deck: null };
  assert.deepEqual(tileProblems([{ ...tile, empty: 772 }], []), ['tile "disk" is empty for 772px of its 980']);
  assert.deepEqual(tileProblems([{ ...tile, empty: 290 }], []), [], 'under a third of the tile');
  assert.deepEqual(tileProblems([{ ...tile, h: 300, empty: 150 }], []), [], 'half of a short tile is still a small gap');
});

test('the look at a copy reads its port, picture, screens and clicks, and refuses the rest', async () => {
  const { readArgs, pictureFor, tilePicture } = await import('../../tools/first-run-journey/look.mjs');
  const one = readArgs(['3062', 'a.png']);
  assert.deepEqual([one.port, one.out, one.clicks], [3062, 'a.png', []]);
  assert.deepEqual(one.screens, [{ name: 'monitor', width: 1920, height: 1080 }], 'a desk monitor unless asked');
  const two = readArgs(['3064', 'b.png', '--size', 'edge,phone', '--click', 'text=Tasks', '--click', '#x']);
  assert.deepEqual(two.screens.map((s) => s.name), ['edge', 'phone']);
  assert.deepEqual(two.clicks, ['text=Tasks', '#x']);
  assert.deepEqual(readArgs(['3064', 'b.png', '--size', '1600x900']).screens, [{ name: '1600x900', width: 1600, height: 900 }]);
  assert.throws(() => readArgs(['a.png']), /usage/);
  assert.throws(() => readArgs(['3062', 'a.png', '--size', 'big']), /unknown screen "big"/);
  assert.equal(pictureFor('out/a.png', 'edge', 1), 'out/a.png');
  assert.equal(pictureFor('out/a.png', 'edge', 3), 'out/a-edge.png');
  assert.equal(tilePicture('out/a.png', 'phone', 'media-group'), 'out/a-phone-media-group.png', 'a tile under the fold');
  assert.equal(tilePicture('out/a.png', 'phone', 'w/1'), 'out/a-phone-w_1.png', 'never a folder from an id');
});

test('every screen Xenon promises is in the full look, and only a phone and an upright tablet scroll', async () => {
  const { SCREENS, screensFor } = await import('../../tools/first-run-journey/screens.mjs');
  const all = screensFor('all');
  assert.equal(all.length, Object.keys(SCREENS).length);
  const sizes = all.map((s) => `${s.width}x${s.height}`);
  // The Edge flat and stood up, the sensor-panel bars of docs/sensor-panel.html, an upright monitor.
  for (const size of ['2560x720', '720x2560', '1920x480', '1280x400', '1080x1920', '390x844']) assert.ok(sizes.includes(size), size);
  assert.deepEqual(all.filter((s) => s.scrolls).map((s) => s.name), ['tablet-upright', 'phone', 'phone-side']);
});

test('on a page that scrolls on purpose a tile below the fold is fine, one wider than the screen is not', async () => {
  const { tileProblems } = await import('../../tools/first-run-journey/tiles.mjs');
  const tile = { id: 'media', w: 370, h: 400, onScreen: false, inWidth: true, text: 'Nothing playing', pictures: 1, spill: false, empty: 0, deck: null };
  assert.deepEqual(tileProblems([tile], [], [], { scrolls: true }), []);
  assert.deepEqual(tileProblems([tile], []), ['tile "media" runs past the screen'], 'a desk screen does not scroll');
  assert.deepEqual(tileProblems([{ ...tile, inWidth: false }], [], [], { scrolls: true }), ['tile "media" runs past the screen']);
});
