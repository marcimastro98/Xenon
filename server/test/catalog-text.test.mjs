// The paid packs' descriptions in the Store's languages (server/store-catalog/catalog-text.js):
// the site's text.json, read key by key, attached to an entry only while the translation was
// made from the English it shows now, and never in the way of the Store opening.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';

const requireCjs = createRequire(import.meta.url);
const text = requireCjs('../store-catalog/catalog-text.js');
const cat = requireCjs('../store-catalog/community-catalog.js');

const EN = 'A herbarium you tend.';
const FILE = { _note: 'x', entries: { codex: { en: EN, it: 'Un erbario da curare.', sv: 'Ett herbarium.', ja: 42 } } };

beforeEach(() => { cat._resetCache(); cat._setFetcher(null); text._reset(); });

test('the file is read key by key: known languages, real ids, strings within the limit', () => {
  const raw = { entries: {
    codex: { en: EN, it: 'Un erbario.', sv: 'nej', fr: '', es: 7, zh: 'x'.repeat(5000) },
    '../up': { en: EN, it: 'no' },
    __proto__: { en: EN, it: 'no' },
    noen: { it: 'senza inglese' },
    arr: ['x'],
  } };
  const out = text.normalizeTexts(raw);
  assert.deepEqual(Object.keys(out), ['codex']);
  assert.deepEqual({ ...out.codex }, { en: EN, it: 'Un erbario.' });
  for (const bad of [null, 'x', [], { entries: [] }, { entries: 'x' }]) assert.deepEqual(Object.keys(text.normalizeTexts(bad)), []);
});

test('an entry gets its translations only while its description is the English they came from', () => {
  const texts = text.normalizeTexts(FILE);
  const same = { id: 'codex', description: EN };
  const changed = { id: 'codex', description: 'A herbarium you tend, now with seeds.' };
  const other = { id: 'other', description: EN };
  const [a, b, c] = /** @type {any[]} */ (text.withTranslations([same, changed, other], texts));
  assert.deepEqual(a.descriptions, { it: 'Un erbario da curare.' });
  assert.equal('descriptions' in same, false, 'the cached entry is never changed');
  assert.equal(b, changed);
  assert.equal(c, other);
  assert.equal(text.withTranslations([same], null)[0], same);
});

test('nothing is fetched before the cache has a home, and a read never waits for the network', async () => {
  let calls = 0;
  text._setFetcher(async () => { calls++; return { text: JSON.stringify(FILE), etag: '"1"' }; });
  assert.equal(text.current(), null);
  assert.equal(calls, 0);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xtext-'));
  text.initCache(dir);
  assert.equal(text.current(), null, 'the first read answers at once, with nothing');
  await text.refresh();
  assert.equal(calls, 1);
  assert.equal(text.current().codex.it, 'Un erbario da curare.');
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'community-catalog-text-cache.json'), 'utf8'));
  assert.equal(saved.entries.codex.it, 'Un erbario da curare.');
  // A restart reads the saved copy, then refreshes it.
  text._reset();
  text._setFetcher(async () => { throw new Error('offline'); });
  text.initCache(dir);
  assert.equal(text.current().codex.it, 'Un erbario da curare.');
  await text.refresh();
  assert.equal(text.current().codex.it, 'Un erbario da curare.', 'offline keeps the copy at hand');
});

test('the Store catalog carries the translations of the entries they still fit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xtext-'));
  cat._setFetcher(async () => ({ text: JSON.stringify({ entries: [
    { id: 'codex', kind: 'widget', name: 'Codex', description: EN, code: 'x' },
    { id: 'rain', kind: 'widget', name: 'Rain', description: 'Rain.', code: 'y' },
  ] }), etag: '"c"' }));
  cat.initCache({ dataDir: dir, appVersion: '5.3.2' });
  text._setFetcher(async () => ({ text: JSON.stringify(FILE), etag: '"t"' }));
  await text.refresh();
  const out = await cat.fetchVisibleCatalog(false);
  const byId = Object.fromEntries(out.entries.map((e) => [e.id, e]));
  assert.deepEqual(byId.codex.descriptions, { it: 'Un erbario da curare.' });
  assert.equal(byId.rain.descriptions, undefined);
});

test('the Store shows the description in the app\'s language, and English when there is none', () => {
  const src = readFileSync(path.join(import.meta.dirname, '..', 'js', 'community-gallery', 'words.js'), 'utf8');
  const doc = { documentElement: { lang: 'it' } };
  const ctx = { window: {}, document: doc, makeEl: () => ({}) };
  vm.runInNewContext(src, ctx);
  const { descOf } = ctx.window.CommunityGalleryWords;
  const entry = { description: EN, descriptions: { it: 'Un erbario da curare.' } };
  assert.equal(descOf(entry), 'Un erbario da curare.');
  doc.documentElement.lang = 'de';
  assert.equal(descOf(entry), EN);
  doc.documentElement.lang = 'constructor';
  assert.equal(descOf(entry), EN);
  assert.equal(descOf({ description: EN, descriptions: { de: 7 } }), EN);
  assert.equal(descOf({}), '');
  assert.equal(descOf(null), '');
});
