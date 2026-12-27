// The first page a phone or tablet shows (server/pair.html), before it is let in: one key when the code
// came with the camera, the code to type when it did not. Its script runs here on a small DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { makeDom, settle } from './mini-dom.mjs';

const HTML = readFileSync(new URL('../pair.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SCRIPT = HTML.slice(HTML.indexOf('<script>') + '<script>'.length, HTML.indexOf('</script>'));
const LANGS = ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl'];
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';

function page({ hash = '', language = 'en-US', userAgent = IPHONE, maxTouchPoints = 5, answers = [] } = {}) {
  const { document } = makeDom();
  document.documentElement.lang = '';
  const at = {};
  for (const [id, tag] of [['title', 'h1'], ['sub', 'p'], ['msg', 'p'], ['form', 'form'], ['typed', 'div'], ['code-label', 'label'], ['code', 'input'], ['go', 'button'], ['note', 'p']]) {
    at[id] = Object.assign(document.createElement(tag), { id });
    document.body.append(at[id]);
  }
  const posts = [];
  const went = [];
  const heard = {};
  const location = { hash, pathname: '/pair', replace: (to) => went.push(to) };
  const ctx = {
    document, location, console,
    navigator: { language, userAgent, maxTouchPoints },
    history: { replaceState: (_state, _title, to) => { location.hash = ''; went.push('stripped:' + to); } },
    addEventListener: (type, fn) => { heard[type] = fn; },
    fetch: async (url, init) => {
      posts.push([url, JSON.parse(init.body)]);
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return { status: 200, json: async () => answer || { ok: true } };
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SCRIPT, ctx);
  const send = async () => { at.form._handlers.submit.forEach((fn) => fn({ preventDefault() {} })); await settle(); };
  const scan = (code) => { location.hash = '#' + code; heard.hashchange(); };
  return { ctx, document, at, posts, went, send, scan };
}

test('scanned: one key to press, no field and no keyboard, and the code leaves the address', async () => {
  const p = page({ hash: '#ABCD2345' });
  assert.equal(p.at.title.textContent, 'Connect this device');
  assert.equal(p.at.sub.textContent, 'Xenon opens right here, in the browser.');
  assert.equal(p.at.typed.hidden, true);
  assert.notEqual(p.document.activeElement, p.at.code, 'the keyboard would cover the key');
  assert.deepEqual(p.went, ['stripped:/pair'], 'a picture of this page carries no live invitation');
  await p.send();
  assert.deepEqual(p.posts, [['/api/remote-access/redeem', { code: 'ABCD2345', name: 'iPhone' }]]);
  assert.equal(p.went.at(-1), '/', 'the dashboard, at once');
  assert.ok(p.document.body.classList.contains('is-in'));
});

test('typed: the field is there and ready, and the dash of the code does not matter', async () => {
  const p = page();
  assert.equal(p.at.sub.textContent, 'Type the code you see on your PC.');
  assert.equal(p.at.typed.hidden, false);
  assert.equal(p.document.activeElement, p.at.code);
  await p.send();
  assert.deepEqual(p.posts, [], 'nothing typed, nothing sent: an empty try would count');
  p.at.code.value = 'abcd-2345';
  await p.send();
  assert.equal(p.posts[0][1].code, 'ABCD2345');
});

test('a dead code: it says so, asks for a new one, and does not send the same one again', async () => {
  const p = page({ hash: '#ABCD2345', answers: [{ ok: false, error: 'bad_code' }] });
  await p.send();
  assert.match(p.at.msg.textContent, /not valid or has expired/);
  assert.equal(p.at.typed.hidden, false, 'the field, for the new code');
  assert.equal(p.at.code.value, '');
  assert.equal(p.at.sub.hidden, true, 'the words take its place, above the keyboard');
  assert.equal(!!p.at.go.disabled, false);
  await p.send();
  assert.equal(p.posts.length, 1, 'a few wrong tries burn a code');
  p.scan('WXYZ6789');
  assert.equal(p.at.msg.textContent, '');
  assert.equal(p.at.typed.hidden, true, 'a new code from the camera: one key again');
  await p.send();
  assert.equal(p.posts[1][1].code, 'WXYZ6789');
});

test('too many tries and no answer each say what to do, and keep the code', async () => {
  const p = page({ hash: '#ABCD2345', answers: [{ ok: false, error: 'rate_limited' }, new Error('offline')] });
  await p.send();
  assert.match(p.at.msg.textContent, /Wait a minute/);
  assert.equal(p.at.code.value, 'ABCD2345');
  await p.send();
  assert.match(p.at.msg.textContent, /same network/);
  assert.equal(p.at.go.textContent, 'Connect', 'ready to be pressed again');
});

test('the name in the list on the PC is the kind of device, or the model an Android says', async () => {
  const name = async (userAgent, maxTouchPoints = 5) => {
    const p = page({ hash: '#ABCD2345', userAgent, maxTouchPoints });
    await p.send();
    return p.posts[0][1].name;
  };
  assert.equal(await name('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5), 'iPad', 'it asks for desktop pages');
  assert.equal(await name('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0), 'Mac');
  assert.equal(await name('Mozilla/5.0 (Linux; Android 14; SM-X200 Build/UP1A) Chrome/130.0'), 'SM-X200');
  assert.equal(await name('Mozilla/5.0 (Linux; Android 10; K) Chrome/130.0'), 'Android', 'Chrome says K for every model');
  assert.equal(await name('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows PC');
});

test('every word in all 11 languages; another language reads English', () => {
  const words = vm.runInNewContext('(' + SCRIPT.match(/var WORDS = (\{[\s\S]*?\n {2}\});/)[1] + ')');
  const keys = vm.runInNewContext(SCRIPT.match(/var KEYS = (\[.*?\]);/)[1]);
  assert.deepEqual(Object.keys(words).sort(), [...LANGS].sort());
  for (const lang of LANGS) {
    assert.equal(words[lang].length, keys.length, lang);
    words[lang].forEach((text, i) => {
      assert.ok(text.trim(), lang + ' ' + keys[i]);
      if (lang !== 'en' && keys[i] !== 'code') assert.notEqual(text, words.en[i], lang + ' ' + keys[i]);
    });
  }
  assert.equal(page({ language: 'it-IT' }).at.title.textContent, 'Collega questo dispositivo');
  assert.equal(page({ language: 'sv-SE' }).at.title.textContent, 'Connect this device');
  assert.equal(page({ language: 'constructor' }).document.documentElement.lang, 'en');
});

// What a device can load before it is let in stays as small as it looks.
test('the page asks for nothing else and writes no markup', () => {
  assert.doesNotMatch(HTML, /<link|<img|<script src|@import|url\(/);
  assert.doesNotMatch(SCRIPT, /innerHTML|document\.write|eval\(/);
  assert.deepEqual([...SCRIPT.matchAll(/fetch\('([^']+)'/g)].map((m) => m[1]), ['/api/remote-access/redeem']);
  assert.match(HTML, /prefers-reduced-motion: reduce/);
});
