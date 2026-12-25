// The story of Xenon's 2026 (js/year-story/): when it is told, the message that opens it, its words in
// all 11 languages, the pictures it names, and the crowd's places.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(SERVER, file), 'utf8');
const Tables = createRequire(import.meta.url)('../app-strings/tables.js');
const plain = (v) => JSON.parse(JSON.stringify(v));

function load(...files) {
  const heard = [];
  const document = { readyState: 'loading', addEventListener: (_name, fn) => heard.push(fn), getElementById: () => null };
  const ctx = vm.createContext({ console, document, heard, t: (key) => key });
  ctx.window = ctx;
  for (const file of files) vm.runInContext(read(`js/year-story/${file}.js`), ctx);
  return ctx;
}

test('it is told from 20 December to the end of January, and not after', () => {
  const { XenonYear } = load('year');
  const on = (y, m, d) => XenonYear.due(new Date(y, m - 1, d, 12));
  assert.deepEqual([on(2026, 12, 19), on(2026, 12, 20), on(2027, 1, 31), on(2027, 2, 1), on(2027, 12, 25)], [false, true, true, false, false]);
});

test('its message opens it, and the server keeps its button', () => {
  const msg = load('year').XenonYear.message((key) => key, (body) => body);
  assert.deepEqual([msg.kind, msg.surface, plain(msg.action)], ['year', 'dashboard', { type: 'year', label: 'year_msg_open' }]);
  assert.match(read('ai/bit-message-clean.js'), /APP_ACTIONS = new Set\([^)]*'year'/);
  assert.match(read('js/ai/bit-messages.js'), /year: \(\) => window\.XenonYear\?\.open\(\)/);
});

test('the page tells it on its own, with no Bit on it, and only while it is due', () => {
  for (const [day, told] of [[new Date(2026, 11, 25), 1], [new Date(2027, 2, 1), 0]]) {
    const ctx = load('year');
    const filed = [];
    ctx.BitMessages = { firstLine: (body) => body, file: (list) => filed.push(...list) };
    ctx.XenonStartupCards = { whenReady: (fn) => fn() };
    vm.runInContext(`{ const Real = Date; globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [${+day}])); } }; }`, ctx);
    ctx.heard.forEach((fn) => fn());
    assert.equal(filed.length, told, String(day));
  }
});

test('it reaches who has Bit switched off, once, and not on the day of the install', async (t) => {
  const { createBitMessages } = createRequire(import.meta.url)('../ai/bit-messages.js');
  const dir = mkdtempSync(path.join(tmpdir(), 'xenon-year-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const settings = { bitAi: false };
  const now = +new Date(2026, 11, 25, 12);
  const inbox = createBitMessages({ file: path.join(dir, 'inbox.json'), settings: () => settings, now: () => now });
  const msg = plain(load('year').XenonYear.message((key) => key, (body) => body));
  await inbox.post({ messages: [msg], live: { bit: [] } });
  settings.firstRunDay = '2026-12-25';
  assert.equal((await inbox.view('dashboard')).next, null);
  settings.firstRunDay = '2026-12-01';
  assert.equal((await inbox.view('dashboard')).next?.id, msg.id);
  await inbox.shown(msg.id);
  await inbox.read(msg.id);
  await inbox.post({ messages: [msg], live: { bit: [] } });
  assert.equal((await inbox.view('dashboard')).next, null);
});

test('the heart grows from a few cells to the whole, even on both sides, and never loses one', () => {
  const { YearHeart } = load('year-heart');
  const all = plain(YearHeart.cells());
  const sizes = YearHeart.STAGES.map((_, i) => all.filter((c) => c.stage <= i));
  sizes.forEach((list, i) => {
    assert.ok(!i || list.length > sizes[i - 1].length, `beat ${i} adds to it`);
    const at = new Set(list.map((c) => `${c.x},${c.row}`));
    assert.ok(list.every((c) => at.has(`${-c.x},${c.row}`)), `beat ${i} is even`);
  });
  assert.equal(sizes.at(-1).length, all.length);
  assert.ok(all.every((c) => c.stage >= 0));
});

test('every word in all 11 languages, with the values it carries', () => {
  const used = new Set(['year', 'year-heart', 'year-scenes', 'year-end', 'year-story', 'year-data'].flatMap((f) => read(`js/year-story/${f}.js`).match(/(?<=')year_[a-z0-9_]+(?=')/g) || []));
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
