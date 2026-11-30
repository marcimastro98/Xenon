// A creation that did not land, said under Bit's reply by Xenon itself (js/ai/reply-made.js),
// from the `made` action the server sends at each making tool's end (server/ai/ai-made.js).
// Real case, 30 Nov 2026: a widget refused at install read as made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt', 'nl', 'ru', 'ja', 'ko', 'zh'];

function rig({ voice = false } = {}) {
  const dom = makeDom();
  if (voice) dom.document.body.classList.add('ai-voice-mode');
  const timers = [];
  const ctx = { document: dom.document, console, setTimeout: (fn) => timers.push(fn), t: (k) => `t:${k}` };
  ctx.window = ctx;
  vm.runInNewContext(read('../js/ai/reply-made.js'), ctx);
  const bubble = () => { const b = dom.mkEl('div'); dom.document.body.appendChild(b); return b; };
  return { M: ctx.BitMade, bubble, timers };
}

const lines = (b) => b.querySelectorAll('.ai-made-failed').map((p) => p.textContent);

test('a refused widget gets a line under the reply, with what to do', () => {
  const { M, bubble } = rig();
  M.queue({ tool: 'create_widget', ok: false, code: 'bad_manifest' });
  const b = bubble();
  M.take(b);
  assert.deepEqual(lines(b), ['t:ai_made_failed_widget t:ai_made_why_other']);
  assert.equal(b.querySelector('.ai-made-failed').getAttribute('role'), 'status');
  const next = bubble();
  M.take(next);
  assert.deepEqual(lines(next), [], 'said once');
});

test('a retry that worked says nothing; the reasons a person can act on have their own words', () => {
  const { M, bubble } = rig();
  M.queue({ tool: 'create_widget', ok: false, code: 'bad_manifest' });
  M.queue({ tool: 'create_widget', ok: true, code: '' });
  M.queue({ tool: 'configure_deck', ok: false, code: 'too_large' });
  M.queue({ tool: 'not_a_tool', ok: false, code: 'x' });
  const b = bubble();
  M.take(b);
  assert.deepEqual(lines(b), ['t:ai_made_failed_deck t:ai_made_why_big']);
  assert.deepEqual(JSON.parse(JSON.stringify(M.failures(new Map([['create_widget', 'sdk_disabled'], ['create_preset', 'not_yours'], ['create_dashboard_style', 'install_failed']])))),
    [['widget', 'off'], ['preset', 'theirs'], ['style', 'disk']]);
});

test('in a voice turn, or with no bubble to take them, the ends are dropped', () => {
  const voice = rig({ voice: true });
  voice.M.queue({ tool: 'create_widget', ok: false, code: 'x' });
  const b = voice.bubble();
  voice.M.take(b);
  assert.deepEqual(lines(b), []);
  const lost = rig();
  lost.M.queue({ tool: 'create_widget', ok: false, code: 'x' });
  lost.timers.forEach((fn) => fn());
  const late = lost.bubble();
  lost.M.take(late);
  assert.deepEqual(lines(late), []);
});

test('the action reaches the line, and every language has the words', () => {
  assert.match(read('../js/ai/client-actions.js'), /case 'made':[^\n]*\n\s*if \(window\.BitMade\) window\.BitMade\.queue\(args\);/);
  assert.match(read('../js/ai/bubbles.js'), /if \(role === 'assistant' && window\.BitMade\) BitMade\.take\(bubble\);/);
  assert.match(read('../index.html'), /<script src="js\/ai\/reply-made\.js"><\/script>/);
  const keys = ['widget', 'preset', 'background', 'style', 'deck'].map((k) => `ai_made_failed_${k}`)
    .concat(['big', 'off', 'theirs', 'disk', 'other'].map((k) => `ai_made_why_${k}`));
  for (const l of LANGS) {
    const src = read(`../js/i18n/${l}.js`);
    for (const k of keys) assert.match(src, new RegExp(`\\n  ${k}: '[^']+',`), `${l} ${k}`);
  }
});
