// tools/fit-check looks at every widget and every window of the app at the sizes people use. Text cut in short
// tiles and at 130% reached people in December 2026 because nobody had looked: here a new widget cannot skip it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { readFileSync } from './browser-source.mjs';
import { FILLED_BY_THE_DEMO, SIZES, parseArgs as widgetArgs, widgetIds } from '../../tools/fit-check/widgets.mjs';
import { parseArgs as screenArgs, screens } from '../../tools/fit-check/screens.mjs';
import { SCALES, edgeAt, inTurns, keyOf, readKnown, unknownOnes } from '../../tools/fit-check/report.mjs';
import { FIXTURE_TILES } from '../../tools/tile-previews/fixtures.mjs';
import { moreDataFor } from '../../tools/site-shots/widgets.mjs';

const ids = widgetIds();

test('every widget is checked full of data, never empty', () => {
  assert.ok(ids.length > 40);
  const empty = ids.filter((id) => !FILLED_BY_THE_DEMO.includes(id) && !FIXTURE_TILES.includes(id) && !moreDataFor(id));
  assert.deepEqual(empty, [], 'a new widget needs invented data in tools/tile-previews/fixtures*.mjs, then node tools/fit-check/widgets.mjs <id>');
  assert.deepEqual(FILLED_BY_THE_DEMO.filter((id) => !ids.includes(id)), []);
});

test('it looks at the smallest tile a gesture makes, at every interface scale', () => {
  const source = readFileSync(new URL('../js/tile-arrange/arrange-apply.js', import.meta.url), 'utf8');
  const [, w, h] = /LEAST = Object\.freeze\(\{ w: (\d+), h: (\d+) \}\)/.exec(source).map(Number);
  assert.deepEqual(SCALES, [1, 1.3, 1.5]);
  const { width, height } = edgeAt(SCALES.at(-1));
  assert.ok(Math.abs((width / 24) * SIZES.least[0] - w) < 40, 'the width of `least` is the one of LEAST');
  assert.ok(Math.abs((height / 16) * SIZES.least[1] - h) < 40, 'the height of `least` is the one of LEAST');
});

test('it opens every page of Xenon and every window the census knows', () => {
  const all = screens().map((s) => s.id);
  assert.equal(new Set(all).size, all.length, 'two screens with one name');
  for (const id of ['xenon-general', 'xenon-airflow', 'store-home', 'bit-pocket', 'deck-editor', 'palette', 'home-edit']) assert.ok(all.includes(id), id);
});

test('what is left on purpose says why, and names something that exists', () => {
  const names = new Set([...ids, ...screens().map((s) => s.id)]);
  for (const [key, why] of Object.entries(readKnown())) {
    assert.ok(names.has(key.split(':')[0]), `${key}: no such widget or screen`);
    assert.ok(why.length > 20, `${key}: say why it is left`);
  }
});

test('a finding is told once per kind, without its words, and an accepted one is not told', () => {
  const report = [
    { id: 'obs', where: 'half 150%', found: ['below .obs-btn "End stream"'] },
    { id: 'obs', where: 'half 150% de', found: ['below .obs-btn "Stream beenden"'] },
    { id: 'lyrics', where: 'phone', found: ['gone .lyv-w "City"'] },
  ];
  const left = unknownOnes(report, { 'lyrics: gone .lyv-w': 'the lines scroll by themselves' });
  assert.deepEqual(left.map((l) => [l.key, l.places]), [['obs: below .obs-btn', ['half 150%', 'half 150% de']]]);
  assert.equal(keyOf('disk', 'covered .a "x" by .b'), 'disk: covered .a by .b');
});

test('names and options are checked', () => {
  assert.deepEqual(widgetArgs(['deck', '--langs', 'de,ru', '--looks', 'retro']).tiles, ['deck']);
  assert.throws(() => widgetArgs(['decks']), /not a widget/);
  assert.throws(() => widgetArgs(['--looks', 'neon']), /--looks/);
  assert.throws(() => screenArgs(['--part', '4/3']), /--part/);
  const parts = [1, 2, 3].flatMap((n) => widgetArgs(['--part', `${n}/3`]).tiles);
  assert.deepEqual(parts.sort(), [...ids].sort(), 'the parts together are every widget');
});

// 27 Dec 2026: the space map of the Disk tile lost its names because its cells carried `is-stacked`, the class of
// the phone page, whose rule makes the element as tall as the screen.
test('no other script gives its elements a class the page itself is styled by', () => {
  const css = readFileSync(new URL('../components/PhoneView/PhoneView.css', import.meta.url), 'utf8');
  assert.match(css, /^\.is-stacked,/m);
  const dir = new URL('../js/', import.meta.url);
  const wrong = readdirSync(dir, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.js') && !f.startsWith('phone/'))
    .filter((f) => /(?:add|toggle)\([^)]*'is-stacked'|className = '[^']*\bis-stacked\b/.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(wrong, []);
});

test('a page that does not load is tried again, then told, and the others go on', async () => {
  const tries = {};
  const report = await inTurns([{ id: 'slow' }, { id: 'dead' }, { id: 'fine' }], 2, async ({ id }) => {
    tries[id] = (tries[id] || 0) + 1;
    if (id === 'dead' || (id === 'slow' && tries.slow === 1)) throw new Error('Timeout\nlog');
    return [{ id, where: 'phone', found: [] }];
  });
  assert.deepEqual(report.map((r) => r.id).sort(), ['dead', 'fine', 'slow']);
  assert.deepEqual(report.find((r) => r.id === 'dead').found, ['error "Timeout"']);
});

test('a key keeps its distance when what stood between is hidden', () => {
  const css = (name) => readFileSync(new URL(`../components/${name}.css`, import.meta.url), 'utf8');
  // The Bit stands over the picture of the appeal: with Bit switched off the ticket touched the picture.
  assert.match(css('SupportAsk/SupportAsk'), /\.support-appeal \.pshow-pic(?:\.is-card)? \{[^}]*margin-bottom: \d+px/);
  assert.match(css('SettingsModal/SettingsPageAbout'), /\.settings-note:not\(\[hidden\]\) \+ \.settings-row-keys \{ padding-top: 0; \}/);
  assert.ok(screens().some((s) => s.id === 'appeal-plain'), 'the note without the count is looked at too');
});
