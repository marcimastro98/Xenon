// What a search in the add panels offers when this PC has no good answer: free widgets of
// the Store, found in the person's own language though the Store describes them in English.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { APP_LANGS, appStrings, languagesWith } from './i18n-source.mjs';

const Suggest = createRequire(import.meta.url)('../js/look/store-suggest.js');
const dict = appStrings();
const widget = (id, tags, more = {}) => ({ id, kind: 'widget', name: id, pkgId: `${id}-pkg`, tags, ...more });
const CLOCK = widget('tear-off', ['clock', 'date']);
const ids = (entries, query, opts) => Suggest.find(entries, query, { dict, ...opts }).map((e) => e.id);

test('the word for a clock finds the clock in all eleven languages', () => {
  const words = { en: 'clock', it: 'orologio', es: 'reloj', fr: 'horloge', de: 'Uhr', pt: 'relogio', nl: 'klok', ru: 'часы', ja: '時計', ko: '시계', zh: '时钟' };
  assert.deepEqual(Object.keys(words).sort(), [...APP_LANGS].sort());
  for (const [lang, word] of Object.entries(words)) assert.deepEqual(ids([CLOCK, widget('radar', ['weather'])], word, { lang }), ['tear-off'], lang);
});

test('every language says every group of Store words', () => {
  for (const tag of Suggest.STORE_WORDS) assert.deepEqual(languagesWith(Suggest.wordsKey(tag)), APP_LANGS, tag);
});

test('only what anyone can add now: free, for this system and version, not here already', () => {
  const no = [{ supportersOnly: true }, { locked: true }, { sparks: 200 }, { limited: { dropId: 'x' } }, { needsNewerApp: true }, { notHere: 'macos' }, { kind: 'bundle' }];
  for (const more of no) assert.deepEqual(ids([widget('a', ['clock'], more)], 'clock'), [], JSON.stringify(more));
  assert.deepEqual(ids([CLOCK], 'clock', { installed: ['tear-off-pkg'] }), []);
});

test('at most three, and nothing for a word the Store does not have', () => {
  assert.equal(ids(['a', 'b', 'c', 'd'].map((id) => widget(id, ['clock'])), 'clock').length, 3);
  assert.deepEqual(ids([CLOCK], 'calculator'), []);
  assert.deepEqual(ids(null, 'clock'), []);
});

test('an answer that comes after the person typed on is dropped; offline shows nothing', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const shown = [];
  const show = (entries) => shown.push(entries.map((e) => e.id));
  globalThis.fetch = async () => { throw new Error('offline'); };
  await Suggest.offer('tear', { live: () => true, show });
  globalThis.fetch = async () => ({ json: async () => ({ entries: [CLOCK] }) });
  await Suggest.offer('tear', { live: () => false, show });
  await Suggest.offer('tear', { live: () => true, show });
  assert.deepEqual(shown, [[], ['tear-off']]);
});
