import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { textsOf } from './i18n-source.mjs';
import { passPage } from './pass-rig.mjs';
const require = createRequire(import.meta.url);
const { covers, triedFrom, restoreThemeFor, endedTile, unmarked, endCardItems } = require('../js/store-supporters/trial-pass-ui.js');
const { normalizeContentInstalls } = require('../js/store-catalog/content-installs.js');

// The dashboard half of the pass trial: which Store entries get the button,
// what the end of the trial records and takes off, and what a tile shows after.

const NOW = Date.parse('2026-10-26T12:00:00Z');

test('the trial button shows on supporter drops past their first 30 days, never on limited ones', () => {
  const old = '2026-09-01';
  assert.equal(covers({ id: 'wall-plate', supportersOnly: true, addedAt: old }, NOW), true);
  assert.equal(covers({ id: 'wall-plate', locked: true, addedAt: old }, NOW), true);
  assert.equal(covers({ id: 'fresh', supportersOnly: true, addedAt: '2026-10-10' }, NOW), false, 'a fresh drop is for supporters');
  assert.equal(covers({ id: 'nodate', supportersOnly: true }, NOW), false, 'no date: no promise');
  assert.equal(covers({ id: 'ltd', supportersOnly: true, addedAt: old, limited: { dropId: 'x' } }, NOW), false);
  assert.equal(covers({ id: 'free', addedAt: old }, NOW), false, 'a free entry needs no trial');
  assert.equal(covers({ id: 'feature-devclean', supportersOnly: true, addedAt: old }, NOW), false);
  assert.equal(covers({ id: 'feature-lyrics', supportersOnly: true, addedAt: '2026-10-25' }, NOW), true, 'features are in from day one');
});

test('the trial follows the choice made in the hub, and never opens a drop sold only for Sparks', () => {
  const fresh = '2026-10-20';
  assert.equal(covers({ id: 'now', supportersOnly: true, trial: 'now', addedAt: fresh }, NOW), true, "'now' opens a fresh drop");
  assert.equal(covers({ id: 'never', supportersOnly: true, trial: 'never', addedAt: '2026-01-01' }, NOW), false);
  assert.equal(covers({ id: 'feature-x', supportersOnly: true, trial: 'never' }, NOW), false, "'never' wins over a feature");
  assert.equal(covers({ id: 'sparks-only', locked: true, sparks: 150, addedAt: '2026-01-01' }, NOW), false);
  assert.equal(covers({ id: 'both', supportersOnly: true, locked: true, sparks: 150, addedAt: '2026-01-01' }, NOW), true, 'supporters or Sparks stays in');
  assert.equal(covers({ id: 'ltd-now', supportersOnly: true, trial: 'now', limited: { dropId: 'x' } }, NOW), false, 'limited is never in');
});

test('the end records each trial entry once, with the tiles waiting for its widgets', () => {
  const records = [
    { id: 'xi_a', trial: true, sourceId: 'wall-plate', name: 'Wall Plate', kind: 'widget', resources: { widgetIds: ['casa'] } },
    { id: 'xi_b', trial: true, sourceId: 'wall-plate', name: 'again', kind: 'widget', resources: { widgetIds: ['casa'] } },
    { id: 'xi_c', sourceId: 'free-theme', name: 'Mine', resources: { widgetIds: ['x'] } },
    { id: 'xi_d', trial: true, sourceId: 'nitrato', name: 'Nitrato', kind: 'theme', resources: {} },
  ];
  const assign = { custom: 'casa', 'custom-2': 'other', 'custom-3': 'casa' };
  assert.deepEqual(triedFrom(records, assign), [
    { entryId: 'wall-plate', name: 'Wall Plate', kind: 'widget', widgetIds: ['casa'], tiles: ['custom', 'custom-3'] },
    { entryId: 'nitrato', name: 'Nitrato', kind: 'theme', widgetIds: [], tiles: [] },
  ]);
});

test('the theme that comes back is the one before the FIRST trial install', () => {
  assert.equal(restoreThemeFor([
    { trial: true, installedAt: 30, prevThemeId: 'trial-theme-a' },
    { trial: true, installedAt: 10, prevThemeId: 'carbon' },
    { installedAt: 1, prevThemeId: 'ignored' },
  ]), 'carbon');
  assert.equal(restoreThemeFor([{ trial: true, installedAt: 5 }]), '');
});

test('a tile whose widget the trial took off says so; a supporter gets "put it back"', () => {
  const ended = { state: 'ended', tried: [{ entryId: 'wall-plate', name: 'Wall Plate', widgetIds: ['casa'] }] };
  assert.deepEqual(endedTile(ended, 'casa', false), { entryId: 'wall-plate', name: 'Wall Plate', canPutBack: false });
  assert.equal(endedTile(ended, 'casa', true).canPutBack, true);
  assert.equal(endedTile({ ...ended, state: 'converted' }, 'casa', false).canPutBack, true);
  assert.equal(endedTile(ended, 'other', false), null, 'a widget removed by hand stays "removed"');
  assert.equal(endedTile({ ...ended, state: 'active' }, 'casa', false), null);
  assert.equal(endedTile(null, 'casa', false), null);
});

test('receipts keep the trial mark through normalize, and lose it after a conversion', () => {
  const raw = [{
    id: 'xi_abcd1234', name: 'Wall Plate', kind: 'widget', installedAt: 1, source: 'catalog', sourceId: 'wall-plate',
    trial: true, prevThemeId: 'carbon', resources: { widgetIds: ['casa'] },
  }];
  const [rec] = normalizeContentInstalls(raw);
  assert.equal(rec.trial, true);
  assert.equal(rec.prevThemeId, 'carbon');
  const [bad] = normalizeContentInstalls([{ ...raw[0], prevThemeId: '../x' }]);
  assert.equal(bad.prevThemeId, undefined, 'a theme id that is not one is dropped');
  const [plain] = normalizeContentInstalls([{ ...raw[0], trial: 'yes' }]);
  assert.equal(plain.trial, undefined);
  const [kept] = unmarked([rec]);
  assert.equal(kept.trial, undefined);
  assert.equal(kept.prevThemeId, undefined);
  assert.equal(kept.sourceId, 'wall-plate');
});

test('the end card shows a picture of each thing used, from the Store catalog, with its name', () => {
  const tried = [
    { entryId: 'wall-plate', name: 'Wall Plate', kind: 'widget' },
    { entryId: 'gone', name: 'Gone from the Store', kind: 'theme' },
    { entryId: 'noname', name: '' },
    { entryId: 'wall-plate', name: 'again' },
    { entryId: 'feature-lyrics', name: 'Lyrics', kind: 'feature' },
  ];
  const entries = [{ id: 'wall-plate', kind: 'widget', shots: 2 }, { id: 'other', shots: 1 }];
  assert.deepEqual(endCardItems(tried, entries), [
    { entryId: 'wall-plate', name: 'Wall Plate', kind: 'widget', shots: 2, picture: '' },
    { entryId: 'gone', name: 'Gone from the Store', kind: 'theme', shots: 0, picture: '' },
    // Not a Store entry: the app's own picture of it.
    { entryId: 'feature-lyrics', name: 'Lyrics', kind: 'feature', shots: 0, picture: 'assets/tile-previews/lyrics.webp' },
  ]);
  assert.deepEqual(endCardItems(null, null), []);
  assert.equal(endCardItems(tried, 'not a list')[0].shots, 0, 'no catalog: names only');
});

// The tile of a widget the week took off, drawn by the custom tile's own code. It broke instead of inviting
// while it asked the pass for a function that was gone.
async function emptiedTile(saved) {
  const p = passPage({ answers: {
    '/api/community/trial/check': { ok: true, state: 'ended', used: true, endsAt: NOW - 1000, endDone: true, tried: [{ entryId: 'wall-plate', name: 'Wall Plate', kind: 'widget', widgetIds: ['casa'] }] },
    '/api/community/supporter': { saved },
  } });
  await p.window.TrialPass.refresh();
  await p.settle();
  p.sheet()?.remove(); // the end's own window, tested below
  const read = (file) => readFileSync(new URL(`../js/custom-widget/${file}.js`, import.meta.url), 'utf8');
  p.window.CustomWidgetHostSays = { t: (key) => p.window.t(key) };
  p.run(read('tile-body'));
  const src = read('custom-widget');
  const from = src.indexOf('const tried = window.TrialPass ?');
  const draw = src.slice(from, src.indexOf("showState(body, 'cw_missing'", from));
  p.body = p.document.createElement('div');
  p.document.body.append(p.body);
  p.chosen = 0;
  p.window.tileTest = { body: p.body, swapBtn: { onclick: () => { p.chosen++; } } };
  p.run(`((assignedId, { body, swapBtn }) => {
    const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls || ''; if (text != null) n.textContent = text; return n; };
    const t = window.CustomWidgetHostSays.t;
    const { showState } = window.CustomWidgetTileBody({ ICONS: { puzzle: '' }, el });
    ${draw}
  })('casa', window.tileTest)`);
  return p;
}

test('a tile whose widget the week took off says so and invites with the ticket, its price on it', async () => {
  const p = await emptiedTile(false);
  const { words } = p;
  assert.equal(p.body.querySelector('.cw-state-txt').textContent, words.trial_tile_ended.replace('{name}', 'Wall Plate'));
  const [join, code, other] = p.body.querySelectorAll('button');
  assert.ok(join.classList.contains('spass-ticket') && join.classList.contains('is-offer'));
  assert.equal(join.querySelector('b').textContent, words.trial_support);
  assert.equal(join.querySelector('small').textContent, '50\u00a0USD a year or 5\u00a0USD a month');
  assert.deepEqual([code, other].map((b) => b.textContent), [words.gallery_have_code, words.cw_unassign]);
  other.click();
  assert.equal(p.chosen, 1);
  join.click();
  await p.settle();
  assert.equal(p.sheet().dataset.source, 'trial-tile', 'the support sheet, counted under its own label');
});

test('on a PC that keeps a code the same tile offers to put the widget back, with nothing to buy', async () => {
  const p = await emptiedTile(true);
  assert.equal(p.body.querySelector('.cw-state-txt').textContent, p.words.trial_tile_back.replace('{name}', 'Wall Plate'));
  assert.deepEqual(p.body.querySelectorAll('button').map((b) => b.textContent), [p.words.trial_put_back, p.words.cw_unassign]);
  assert.equal(p.body.querySelector('.spass-ticket'), null);
});

// ── The end and the thank-you, in the window of the pass ──────────────────

const TRIED = [
  { entryId: 'lakeside', name: 'Lakeside', kind: 'theme', widgetIds: [] },
  { entryId: 'feature-lyrics', name: 'Lyrics', kind: 'feature', widgetIds: [] },
];
const SHOP = { entries: [{ id: 'lakeside', name: 'Lakeside', kind: 'theme', locked: true, shots: 1, addedAt: '2026-01-01' }] };
async function after({ state = 'ended', tried = TRIED, saved = false, contentInstalls = [], endsAt = NOW - 1000 } = {}) {
  const page = passPage({
    settings: { contentInstalls },
    answers: { '/api/community/trial/check': { ok: true, state, used: true, endsAt, endDone: true, tried }, '/api/community/supporter': { saved }, '/api/community/catalog': SHOP },
  });
  await page.window.TrialPass.refresh();
  await page.settle();
  return page;
}

test('the end has one main key, joining with both prices, and the code and "not now" as quiet ways on', async () => {
  const p = await after();
  const tickets = p.document.querySelectorAll('.spass-ticket');
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].querySelector('b').textContent, p.words.pass_take_back);
  assert.equal(tickets[0].querySelector('small').textContent, '50\u00a0USD a year or 5\u00a0USD a month');
  assert.deepEqual(p.texts('.pwin-more > .pwin-quiet'), [p.words.gallery_have_code, p.words.trial_not_now]);
  assert.deepEqual(p.texts('.support-sheet-lead'), [p.words.trial_end_back], 'it says that it is off this PC, and how it comes back');
  tickets[0].click();
  await p.settle();
  assert.equal(p.sheet().dataset.source, 'trial-end', 'the support sheet, counted under its own label');
  assert.ok(p.sheet().classList.contains('join-sheet'));
});

test('the end shows what was used, gone dark and marked as removed', async () => {
  const p = await after();
  assert.ok(p.one('.pshow').classList.contains('is-off'));
  assert.deepEqual(p.texts('.pshow-list button'), TRIED.map((x) => x.name + p.words.pass_off));
  assert.equal(p.one('.spass-facts'), null);
});

test('with nothing tried the end shows what the pass opens, and promises nothing back', async () => {
  const p = await after({ tried: [] });
  assert.equal(p.one('.pshow').classList.contains('is-off'), false);
  assert.equal(p.one('.spass-ticket b').textContent, p.words.trial_support);
  assert.equal(p.document.querySelectorAll('.spass-facts li').length, 3);
});

test('"Not now" closes it, and the same end is never shown twice', async () => {
  const p = await after();
  await p.press(p.words.trial_not_now);
  assert.equal(p.sheet(), null);
  await p.window.TrialPass.refresh();
  await p.settle();
  assert.equal(p.sheet(), null);
  assert.deepEqual(p.opened, [], 'it opens nothing');
});

test('a supporter is thanked, with what they tried one press from coming back, one after the other', async () => {
  const p = await after({ state: 'converted', saved: true, tried: [...TRIED, { entryId: 'casa', name: 'Casa', kind: 'widget', widgetIds: [] }], contentInstalls: [{ id: 'xi_a', sourceId: 'casa' }] });
  const back = [];
  p.window.CommunityGallery.addEntry = async (id) => { back.push(id); return 'current'; };
  assert.deepEqual(p.texts('.support-sheet-title'), [p.words.trial_welcome_title]);
  assert.deepEqual(p.document.querySelectorAll('.pshow-list button').map((b) => b.dataset.pack), ['lakeside', 'feature-lyrics'], 'what is still here is not offered again');
  assert.equal(p.one('.spass-ticket').tag, 'div', 'the pass is theirs: nothing to buy');
  assert.equal(p.one('.spass-ticket small').textContent, p.words.pass_yours);
  const go = p.one('.support-sheet-go');
  assert.equal(go.textContent, p.words.pass_put_back.replace('{name}', 'Lakeside'), 'one key, for the one on the screen');
  go.click();
  await p.settle();
  assert.deepEqual(back, ['lakeside']);
  assert.equal(p.one('[data-pack="lakeside"] small').textContent, p.words.pass_added);
  assert.ok(p.one('.pshow-list [data-pack="feature-lyrics"]'), 'the rest of the list stays');
  assert.ok(p.sheet(), 'and so does the window');
});

test('the words of the end and of the thank-you are in all 11 languages', () => {
  const src = readFileSync(new URL('../js/store-supporters/trial-pass-ui.js', import.meta.url), 'utf8');
  const keys = [...new Set(src.slice(src.indexOf('async function showEndCard()'), src.indexOf('// ── State')).match(/'(?:trial|pass|gallery)_\w+'/g).map((k) => k.slice(1, -1)))];
  assert.ok(keys.length >= 10, String(keys.length));
  for (const key of keys) assert.equal(textsOf(key).length, 11, key);
});

test('nothing in the end card or the tile comes from markup', async () => {
  const src = readFileSync(new URL('../js/store-supporters/trial-pass-ui.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /innerHTML|insertAdjacentHTML|document\.write/);
});

// ── Holes found by trying to keep trial content ─────────────────────────────

test('a look saved on top of an imported animated background stays that import', () => {
  const { themeCardMark } = require('../js/store-catalog/content-installs.js');
  const bg = { enabled: true, code: 'draw()', imported: true, installId: 'xi_abcd1234' };
  assert.deepEqual(themeCardMark({ accent: '#f00', bgCustom: bg }), { imported: true, installId: 'xi_abcd1234' });
  assert.deepEqual(themeCardMark({ accent: '#f00', bgCustom: { code: 'mine()' } }), {}, 'your own background: your card');
  assert.deepEqual(themeCardMark({ accent: '#f00' }, { imported: true, installId: 'xi_zzzz9999' }), { imported: true, installId: 'xi_zzzz9999' });
  assert.deepEqual(themeCardMark({ bgCustom: { ...bg, installId: '../x' } }), { imported: true }, 'a bad id is dropped, the marker is not');
});

test('export leaves an imported background or font out of a tweaked theme; removal takes derived cards', async () => {
  const src = readFileSync(new URL('../js/presets/preset-share.js', import.meta.url), 'utf8');
  const exp = src.slice(src.indexOf('async function themeExportData()'), src.indexOf('async function exportTheme()'));
  assert.match(exp, /bgImported\) delete data\.bgCustom/);
  assert.match(exp, /!fontImported && font/);
  assert.match(src, /filter\(theme => !\(owns\(theme\) && \(themeIds\.has\(theme\.id\) \|\| !legacy\)\)\)/);
  const settings = readFileSync(new URL('../js/settings/settings.js', import.meta.url), 'utf8');
  assert.match(settings, /ContentInstalls\.themeCardMark\(snapshot, opts\)/);
});

test('trial content with no trial file comes off; a conversion needs the saved pass', async () => {
  const src = readFileSync(new URL('../js/store-supporters/trial-pass-ui.js', import.meta.url), 'utf8');
  assert.match(src, /status\.state === 'none'\) \{ await tidyOrphans\(\)/);
  assert.match(src, /now\.state !== 'none'\) return;/, 'asked again before taking anything off');
  assert.match(src, /else if \(supporterSaved\) keepAfterConversion\(\)/);
});

test('a Lyrics widget on the screen opens the trial page by itself: its page has no TrialPass', async () => {
  const src = readFileSync(new URL('../js/media/lyrics-widget.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('function startTrial()'), src.indexOf('async function unlock()'));
  assert.match(body, /else window\.open\(window\.Xenon\.constants\.trialUrl\(/, 'a button that does nothing is the bug this guards');
});

// Two days before the end, the reminder names what comes off and carries the end card's key,
// so it can be acted on and not only read in 8 seconds. With nothing tried it keeps the old words.
test('the reminder names what comes off and has the key that keeps it', async () => {
  const src = readFileSync(new URL('../js/store-supporters/trial-pass-ui.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('function remindIfClose('), src.indexOf('// ── End of the trial'));
  assert.match(fn, /new Intl\.ListFormat\(/);
  assert.match(fn, /endCardItems\(\(status\.tried \|\| \[\]\)\.concat\(triedFrom\(trialReceipts\(\)\)\), null\)/);
  assert.match(fn, /t\('trial_remind_names', [^)]*\)\.replace\('\{names\}', list\)/);
  assert.match(fn, /pass: 'offer', onClick: \(\) => openSupport\('trial-remind'/, 'as the ticket, like every invitation');
  // An empty list formats to nothing, so the old line is what shows.
  assert.equal(new Intl.ListFormat('it').format([]), '');
  assert.equal(new Intl.ListFormat('it').format(['Lyrics', 'Wall Plate']), 'Lyrics e Wall Plate');
  const names = endCardItems([{ entryId: 'feature-lyrics', name: 'Lyrics' }].concat(triedFrom([{ trial: true, sourceId: 'casa', name: 'Wall Plate' }])), null).map((x) => x.name);
  assert.deepEqual(names, ['Lyrics', 'Wall Plate']);
});
