// What the Lyrics tile shows before it is unlocked (js/store-supporters/lyrics-pitch.js): the widget
// at work beside its keys. What these tests hold: the free week leads only where it can still be
// had, a PC that keeps a code is never asked to join, and the sample song is not read aloud.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { textsOf } from './i18n-source.mjs';
import { makeDom } from './mini-dom.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const core = createRequire(import.meta.url);
const Xenon = { constants: core('../../packages/core/src/constants.js'), format: core('../../packages/core/src/format.js') };

function draw(state = {}, words = {}) {
  const { document } = makeDom();
  const window = { Xenon, t: (k) => ({ support_sheet_either: '{year} l’anno o {month} al mese' }[k] ?? k) };
  vm.runInNewContext(read('js/store-supporters/supporter-pass.js'), { window, document, Intl, lang: 'it' });
  vm.runInNewContext(read('js/store-supporters/lyrics-pitch.js'), { window });
  const pressed = [];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, run, disabled) => { const b = el('button', cls, text); b.disabled = !!disabled; b.addEventListener('click', run); return b; };
  const s = {
    codeSaved: false, codeFormOpen: false, unlocking: false, unlockError: '', trialAvailable: false, trialUsed: false,
    supportUrl: 'https://hub.example/go/support?s=lyrics',
    onUnlock: () => pressed.push('unlock'), onTrial: () => pressed.push('week'), onOpenForm: () => pressed.push('form'),
    codeForm: () => el('form', 'the-form'), ...state,
  };
  const box = window.LyricsPitch.render({ el, btn, tr: (k, fb) => words[k] ?? fb ?? k }, s);
  return { box, pressed, keys: box.querySelector('.lyw-actions')?.children ?? [] };
}

test('who never had the free week sees it first, its terms inside the key, and joining as the second one', () => {
  const { box, keys, pressed } = draw({ trialAvailable: true });
  assert.deepEqual(keys.map((k) => [k.tag, k.className]), [['button', 'spass-ticket is-week is-small'], ['a', 'lyw-btn spass-key'], ['button', 'lyw-btn is-ghost']], 'the week is the ticket, joining the quieter key');
  assert.equal(keys[0].querySelector('small').textContent, 'Senza carta, finisce da sola');
  assert.equal(keys[1].querySelector('small').textContent, '50\u00a0USD l’anno o 5\u00a0USD al mese', 'joining says its price wherever it stands');
  assert.equal(box.querySelector('.lyw-note'), null, 'nothing more to read');
  keys.filter((k) => k.tag === 'button').forEach((k) => k.click());
  assert.deepEqual(pressed, ['week', 'form']);
});

test('with the week already had, joining is the one main key', () => {
  const { keys, box } = draw({ trialUsed: true });
  assert.deepEqual(keys.map((k) => k.className), ['spass-ticket is-offer is-small', 'lyw-btn is-ghost']);
  assert.equal(keys[0].querySelector('small').textContent, '50\u00a0USD l’anno o 5\u00a0USD al mese', 'with its price inside');
  assert.equal(keys[0].href, 'https://hub.example/go/support?s=lyrics');
  assert.equal(keys[0].dataset.supportSource, 'lyrics', 'the support sheet opens first');
  assert.equal(keys[0].dataset.supportPlan, undefined, 'on the yearly plan, the one it picks by itself');
  assert.equal(keys[0].rel, 'noopener noreferrer');
  assert.match(box.querySelector('.lyw-note').textContent, /settimana di prova/);
});

test('a PC that keeps a code unlocks with one press and is not asked to join', () => {
  const { box, keys, pressed } = draw({ codeSaved: true, trialAvailable: true });
  assert.equal(box.querySelectorAll('a').length, 0);
  keys[0].click();
  assert.deepEqual(pressed, ['unlock']);
  assert.equal(draw({ codeSaved: true, unlocking: true }).keys[0].disabled, true, 'one press at a time');
});

test('the code form takes the place of the keys, and a refusal is said', () => {
  const { box, keys } = draw({ codeFormOpen: true, unlockError: 'Not a code' });
  assert.equal(box.querySelectorAll('.the-form').length, 1);
  assert.equal(keys.length, 0, 'one thing to do at a time, whatever room the tile has');
  assert.equal(box.querySelector('.lyw-error').textContent, 'Not a code');
});

test('the sample song shows its translation, never twice the same line, and is not read aloud', () => {
  const lines = (words) => draw({}, words).box.querySelector('.lyw-demo');
  const it = lines({ lyrics_sample_lines: 'Le luci|Ogni segnale|Corri|Tieni' });
  assert.equal(it.getAttribute('aria-hidden'), 'true');
  assert.equal(it.children.length, 4);
  assert.deepEqual(it.querySelectorAll('.lyw-demo-sub').map((n) => n.textContent), ['Le luci', 'Ogni segnale', 'Corri', 'Tieni']);
  const same = it.children.map((p) => p.textContent.replace(p.querySelector('.lyw-demo-sub').textContent, '')).join('|');
  assert.equal(lines({ lyrics_sample_lines: same }).querySelectorAll('.lyw-demo-sub').length, 0, 'in its own language the line is written once');
});

test('its sample has four lines in every language, and every page with the tile loads it', () => {
  for (const [code, text] of textsOf('lyrics_sample_lines')) assert.equal(text.split('|').length, 4, code);
  assert.equal(textsOf('lyrics_sample_lines').length, 11);
  for (const page of ['index.html', 'js/layers/layer-tiles.js']) {
    assert.ok(read(page).includes('js/store-supporters/lyrics-pitch.js'), page);
    assert.ok(read(page).includes('LyricsPitch.css'), page);
  }
});

test('its lines stop moving with a frozen window, in a game, and for who asked for less motion', () => {
  const css = read('components/LyricsWidget/LyricsPitch.css');
  for (const at of ['overlay-frozen', 'game-mode', 'perf-mode', 'low-power-gpu']) assert.ok(css.includes('.' + at), at);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /\binfinite\b/);
});
