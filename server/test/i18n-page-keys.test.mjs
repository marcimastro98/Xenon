// Every word the pages ask for by key has an English line. A key dropped from en.js while
// index.html still asks for it shows the bare key on screen in every language ("sharecard_setup_btn"
// on Create and share, 27 Nov 2026), and nothing else would notice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appStrings } from './i18n-source.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const ATTR = /data-i18n(?:-title|-placeholder|-aria-label)?="([a-z0-9_]+)"/g;

test('every key index.html and menu.html ask for has its English words', () => {
  const en = appStrings().en;
  for (const page of ['index.html', 'menu.html']) {
    const keys = new Set([...read(page).matchAll(ATTR)].map((m) => m[1]));
    assert.ok(keys.size > 0, page + ' asks for its words by key');
    const missing = [...keys].filter((k) => typeof en[k] !== 'string' || !en[k].trim());
    assert.deepEqual(missing, [], page);
  }
});

test('the latency card names its number in the page language, not in English everywhere', () => {
  assert.match(read('index.html'), /id="net-latency-tag" data-i18n="net_latency_tag">jitter</);
  const all = appStrings();
  assert.equal(all.fr.net_latency_tag, 'gigue');
  assert.equal(all.zh.net_latency_tag, '抖动');
});

test('a folder field never shows an Italian Windows path on another language or OS', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /placeholder="C:\\Users\\/);
  assert.match(html, /data-i18n-placeholder="settings_slideshow_folder_ph"/);
  assert.match(html, /data-i18n-placeholder="settings_disk_devfolders_ph"/);
});
