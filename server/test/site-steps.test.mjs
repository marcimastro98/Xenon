// The three steps that open the Xeneon Edge, Mac, tablet and phone guides (docs/steps.css): each
// under a picture, in the seven languages, saying what the app does today.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (...at) => readFileSync(join(root, ...at), 'utf8');
const PAGES = ['xeneon-edge-widgets', 'mac', 'tablet-dashboard', 'phone'];
const LANGS = ['it', 'es', 'fr', 'ja', 'ko', 'zh'];
const strip = (html) => html.slice(html.indexOf('<section class="do-in"'), html.indexOf('</section>', html.indexOf('<section class="do-in"')));
const words = (html) => [...strip(html).matchAll(/<(strong|p|b|span) (?:class="[^"]*" )?data-i18n(?:-html)?="([^"]+)">(.*?)<\/\1>/g)].map((m) => [m[2], m[3]]);
const label = (lang, key) => {
  const found = read('server', 'js', 'i18n', lang + '.js').match(new RegExp(`^\\s*${key}: (?:'((?:[^'\\\\]|\\\\.)*)'|"([^"]*)")`, 'm'));
  return (found[1] ?? found[2]).replace(/\\(.)/g, '$1');
};

test('each guide opens with three steps, each with its picture, before the long text', () => {
  for (const page of PAGES) {
    const html = read('docs', page + '.html');
    assert.equal((strip(html).match(/<li>/g) || []).length, 3, page);
    assert.equal((strip(html).match(/<div class="sc" aria-hidden="true">/g) || []).length, 3, page);
    assert.ok(html.indexOf('class="do-in"') < html.indexOf('class="pg-body"'), page);
    assert.match(html, /<link rel="stylesheet" href="\/guide\.css">\s*<link rel="stylesheet" href="\/steps\.css">/, page);
    assert.match(html, /<script src="\/steps\.js" defer><\/script>/, page);
  }
});

test('every picture of the steps is there', () => {
  for (const page of [...PAGES, 'thanks']) {
    for (const [, src] of read('docs', page + '.html').matchAll(/src="(\/images\/(?:steps|brand)\/[^"]+)"/g)) assert.ok(existsSync(join(root, 'docs', src)), src);
  }
  for (const [, src] of read('docs', 'steps.css').matchAll(/url\((\/[^)]+)\)/g)) assert.ok(existsSync(join(root, 'docs', src)), src);
});

test('the copies carry the steps in their own language', () => {
  for (const page of PAGES) {
    const en = Object.fromEntries(words(read('docs', page + '.html')));
    assert.ok(Object.keys(en).length >= 8, page);
    for (const lang of LANGS) {
      for (const [key, text] of words(read('docs', lang, page + '.html'))) {
        // "Applications" is the folder's name in French too.
        if (!(lang === 'fr' && key === 'mac.pic.apps')) assert.notEqual(text, en[key], `${page} ${lang} ${key}`);
      }
    }
  }
});

test('the steps name the keys as the app writes them', () => {
  for (const lang of ['en', ...LANGS]) {
    const at = (page) => read(...(lang === 'en' ? ['docs', page + '.html'] : ['docs', lang, page + '.html']));
    assert.ok(strip(at('xeneon-edge-widgets')).includes(`<strong>${label(lang, 'usage_ask_go')}</strong>`), lang + ' Continue');
    for (const page of ['tablet-dashboard', 'phone']) assert.ok(strip(at(page)).includes(`<strong>${label(lang, 'usage_phone_go')}</strong>`), `${lang} ${page} Show the code`);
    assert.ok(at('phone').includes(label(lang, 'usage_phone_title')), lang + ' Connect your phone or tablet');
  }
});

test('the first step shows the file that its key downloads', () => {
  for (const page of ['xeneon-edge-widgets', 'tablet-dashboard', 'phone']) assert.match(strip(read('docs', page + '.html')), /<b data-dl-file>Xenon-Setup-x64\.exe<\/b>/, page);
  assert.match(read('docs', 'chrome.js'), /\[data-dl-file\]/);
});

test('no guide sends anyone to a key that is gone', () => {
  for (const page of [...PAGES.map((name) => name + '.html'), 'deck.html']) {
    assert.doesNotMatch(read('docs', page), /Complete setup|Add device|Step-by-step guide|installs Node\.js/, page);
  }
});

test('the pictures move once, only for those who did not ask for less motion', () => {
  const css = read('docs', 'steps.css');
  assert.doesNotMatch(css, /infinite/);
  const from = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  const moves = css.slice(from, css.indexOf('\n}\n', from));
  assert.doesNotMatch(css.replace(moves, ''), /animation:/, 'every animation sits in the no-preference block');
});
