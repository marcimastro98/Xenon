// The story of Xenon's 2026 (js/year-story/): when it is told, the message that opens it, its words in
// all 11 languages, the pictures it names, and the crowd's places.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(SERVER, file), 'utf8');
const Tables = createRequire(import.meta.url)('../app-strings/tables.js');
const plain = (v) => JSON.parse(JSON.stringify(v));

function load(...files) {
  const ctx = vm.createContext({ console, t: (key) => key });
  ctx.window = ctx;
  for (const file of files) vm.runInContext(read(`js/year-story/${file}.js`), ctx);
  return ctx;
}

test('it is told from 20 December to the end of January, and not after', () => {
  const { XenonYear } = load('year');
  const on = (y, m, d) => XenonYear.due(new Date(y, m - 1, d, 12));
  assert.deepEqual([on(2026, 12, 19), on(2026, 12, 20), on(2027, 1, 31), on(2027, 2, 1), on(2027, 12, 25)], [false, true, true, false, false]);
});

test("Bit's message opens it, and the server keeps its button", () => {
  const msg = load('year').XenonYear.message((key) => key, (body) => body);
  assert.deepEqual([msg.kind, msg.surface, plain(msg.action)], ['bit', 'dashboard', { type: 'year', label: 'year_msg_open' }]);
  assert.match(read('ai/bit-message-clean.js'), /APP_ACTIONS = new Set\([^)]*'year'/);
  assert.match(read('js/ai/bit-messages.js'), /year: \(\) => window\.XenonYear\?\.open\(\)/);
});

test('every word in all 11 languages, with the values it carries', () => {
  const used = new Set(['year', 'year-scenes', 'year-end', 'year-story', 'year-data'].flatMap((f) => read(`js/year-story/${f}.js`).match(/(?<=')year_[a-z0-9_]+(?=')/g) || []));
  used.add('year_again');
  const english = Tables.parse(read('js/i18n/en.js'), 'en.js');
  const kept = Object.keys(english).filter((key) => key.startsWith('year_'));
  assert.deepEqual([...used].sort(), kept.sort(), 'the words used and the words kept are the same');
  for (const code of Tables.LANGS) {
    const own = Tables.parse(read(`js/i18n/${code}.js`), code);
    for (const key of kept) assert.ok(own[key], `${code} ${key}`);
    assert.match(own.year_crowd_h, /\{n\}/, code);
    assert.match(own.year_you_named, /\{name\}/, code);
    assert.ok(own.year_msg.length <= 600 && own.year_msg_open.length <= 40, `${code}: within what a message may hold`);
  }
});

test('the pictures and the versions it names exist, and no name is thanked twice by mistake', () => {
  const { YearData } = load('year-data');
  for (const [file] of YearData.MADE) assert.ok(existsSync(path.join(SERVER, 'assets/year', `${file}.webp`)), file);
  assert.ok(existsSync(path.join(SERVER, 'assets/year/may.webp')));
  const log = readFileSync(path.join(SERVER, '../CHANGELOG.md'), 'utf8');
  for (const [version] of YearData.STEPS) assert.ok(log.includes(`## [v${version}.0]`), version);
  const twice = YearData.NAMES.filter((name, i) => YearData.NAMES.indexOf(name) !== i);
  assert.deepEqual(plain(twice), ['Justin'], 'two supporters share this first name');
});

test('the crowd stands in reading order, whole, and clear of the words', () => {
  const { YearCrowd } = load('year-crowd');
  for (const [w, h] of [[2560, 720], [1440, 900], [390, 844], [320, 568]]) {
    const words = { x: w * 0.25, y: h * 0.35, w: w * 0.5, h: h * 0.3 };
    const { at } = plain(YearCrowd.places(1115, w, h, [words]));
    assert.equal(at.length, 1115, `${w}x${h}`);
    assert.equal(new Set(at.map(String)).size, 1115, 'one place each');
    assert.ok(at.every(([x, y]) => x < words.x || x > words.x + words.w || y < words.y || y > words.y + words.h));
    assert.ok(at.every(([, y], i) => !i || y >= at[i - 1][1]), 'top to bottom');
  }
});

test('the request of this December is remembered as made, and only a sure answer asks', () => {
  const src = read('js/year-story/year-end.js');
  assert.match(src, /rememberSupportAppeal\?\.\(new Date\(\)\.getFullYear\(\)\)/);
  assert.match(src, /if \(saved === null\) return;/);
});
