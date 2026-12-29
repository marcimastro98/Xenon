// The page after the download (docs/thanks.html) on the home's system: Sofia Sans,
// no tracked monospace caps, prices that name their currency, plain step numbers,
// nothing that keeps moving, controls tall enough for a finger, every site language
// in the menu, and install steps that say what the installer does today.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const page = readFileSync(join(root, 'docs', 'thanks.html'), 'utf8');
// Its own rules and the steps' ones, shared with the guides (docs/steps.css).
const css = page.slice(page.indexOf('<style>'), page.indexOf('</style>')) + readFileSync(join(root, 'docs', 'steps.css'), 'utf8');
const ticket = readFileSync(join(root, 'docs', 'pass.css'), 'utf8');
const LANGS = ['en', 'it', 'es', 'fr', 'ja', 'ko', 'zh'];
const words = runInNewContext(page.slice(page.indexOf('const I18N = {'), page.indexOf('\n};', page.indexOf('const I18N = {')) + 3) + '\nI18N;');
const rules = (selector, sheet = css) => {
  const out = [];
  const re = new RegExp('(?:^|[\\n}])\\s*' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'g');
  let m;
  while ((m = re.exec(sheet))) out.push(m[1]);
  assert.ok(out.length, `no rule ${selector}`);
  return out.join(';');
};

test('the page keeps the site fonts', () => {
  assert.doesNotMatch(css, /'Inter'|JetBrains Mono/);
});

test('no tracked monospace caps anywhere on the page', () => {
  assert.doesNotMatch(css, /text-transform: uppercase/);
  assert.doesNotMatch(css, /letter-spacing: \.\d/);
  for (const sel of ['.do div > strong', '.do p', '.sup h2', '.away-status']) {
    assert.doesNotMatch(rules(sel), /var\(--mono\)/, sel);
  }
});

test('steps are numbered 1, 2, 3, not 01, 02, 03', () => {
  assert.doesNotMatch(css, /decimal-leading-zero/);
});

test('every price names its currency', () => {
  assert.doesNotMatch(page, /'\$\d|"\$\d|\$\d|\d \$|\$\?/);
  for (const price of ['5 USD', '50 USD', '25 USD']) assert.match(page, new RegExp(`<span class="tier-price">${price} `), price);
});

test('nothing keeps moving, and nothing moves for those who asked for no motion', () => {
  assert.doesNotMatch(css, /infinite/);
  assert.doesNotMatch(page, /class="dot"/);
  const moves = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'), css.indexOf('@keyframes'));
  assert.ok(moves.includes('animation:'));
  assert.doesNotMatch(css.replace(moves, ''), /animation:/, 'every animation sits in the no-preference block');
});

test('the supporter ticket is the one of the home, not a copy restyled here', () => {
  assert.match(page, /<link rel="stylesheet" href="\/pass\.css">/);
  assert.doesNotMatch(css, /\.tier|\.pass-own|\.pass \{/);
});

test('the plan keys are tall enough to tap', () => {
  assert.match(rules('.tier-go', ticket), /min-height: 48px/);
});

test('the language menu lists every site language', () => {
  const menu = page.match(/<div class="lang-menu"[^>]*>([\s\S]*?)<\/div>/)[1];
  for (const l of LANGS) assert.match(menu, new RegExp(`data-lang="${l}"`), l);
});

test('no rules left for the old header', () => {
  assert.doesNotMatch(css, /header\.top|\.navbtn|\.logo \{|\.back \{|\.nat \{/);
});

test('every language has every line of the page', () => {
  const keys = Object.keys(words.en).sort();
  for (const l of LANGS) assert.deepEqual(Object.keys(words[l]).sort(), keys, l);
  const asked = [...page.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)].map((m) => m[1]);
  for (const k of asked) assert.ok(words.en[k], k);
});

test('each installer has its three steps, with their words', () => {
  const steps = runInNewContext('(' + page.match(/const STEPS = (\{[\s\S]*?\n {4}\});/)[1] + ')');
  const systems = new Set([...page.match(/const ASSETS = \{([\s\S]*?)\};/)[1].matchAll(/: '([^']+)'/g)].map((m) => m[1]));
  assert.deepEqual(Object.keys(steps).sort(), [...systems].sort());
  for (const [os, three] of Object.entries(steps)) {
    assert.equal(three.length, 3, os);
    for (const [, step] of three) for (const l of LANGS) for (const part of ['h', 'p']) assert.ok(words[l][`t.s.${step}.${part}`], `${l} t.s.${step}.${part}`);
  }
});

test('the steps are those of the installer since 5.1.0: it carries everything and sets itself up', () => {
  // Before it, a first launch asked to press "Complete setup" and downloaded Node.js in a terminal window.
  for (const l of LANGS) for (const [k, v] of Object.entries(words[l])) if (k.startsWith('t.s.')) assert.doesNotMatch(v, /Node\.js|Complete setup/, `${l} ${k}`);
});

// The Windows steps used to greet a Mac too, when the page was opened without a file (28 Dec 2026).
test('opened without a file, the steps are the ones of the computer in front of you', () => {
  const pick = page.slice(page.indexOf('    const HERE = '), page.indexOf('    // A phone, a tablet or a Chromebook, decided in the <head>.'));
  const own = (navigator) => runInNewContext(`${pick}; OWN;`, { navigator });
  assert.equal(own({ platform: 'MacIntel' }), 'Xenon-macOS-universal.dmg');
  assert.equal(own({ platform: 'Linux x86_64' }), 'Xenon-Linux-x86_64.AppImage');
  assert.equal(own({ platform: 'Win32' }), 'Xenon-Setup-x64.exe');
  assert.equal(own({ platform: '', userAgentData: { platform: 'macOS' } }), 'Xenon-macOS-universal.dmg');
  assert.equal(own({}), 'Xenon-Setup-x64.exe');
});
